import { z } from "zod";

import { requireRole, requireVisibleProgram, visibleProgramIds, type Account } from "./auth/access.ts";
import { now } from "./clock.ts";
import { getDb } from "./db.ts";
import { DomainError } from "./errors.ts";
import { validateInput } from "./validation.ts";

type Program = {
  id: string;
  name: string;
  description: string;
  archived_at: Date | null;
  created_by: string;
  created_at: Date;
  updated_at: Date;
};

const programColumns = ["id", "name", "description", "archived_at", "created_by", "created_at", "updated_at"];
const programId = z.uuid();
const programInput = z.strictObject({
  name: z.string().trim().min(1, "Enter a program name.").max(100),
  description: z.string().trim().min(1, "Enter a description.").max(2000),
});
const programChanges = programInput.partial().refine(
  ({ name, description }) => name !== undefined || description !== undefined,
  "Provide a name or description to update.",
);
const listFilters = z.strictObject({ includeArchived: z.enum(["true", "false"]).optional() });
const archiveInput = z.strictObject({}).optional();

export function requireProgramId(input: string): string {
  const result = programId.safeParse(input);
  if (!result.success) throw new DomainError("NOT_FOUND");
  return result.data;
}

export async function listPrograms(user: Account, input: unknown = {}): Promise<Program[]> {
  const { includeArchived } = validateInput(listFilters, input);
  const ids = user.role === "volunteer" ? await visibleProgramIds(user) : undefined;
  if (ids?.length === 0) return [];

  const sql = getDb();
  const scope = ids ? sql`AND id IN ${sql(ids)}` : sql``;
  return sql<Program[]>`
    SELECT ${sql(programColumns)} FROM public.programs
    WHERE (${includeArchived === "true"} OR archived_at IS NULL)
    ${scope}
    ORDER BY name, id
  `;
}

export async function getProgram(user: Account, id: string): Promise<Program> {
  const target = requireProgramId(id);
  if (user.role === "volunteer") await requireVisibleProgram(user, target);

  const sql = getDb();
  const [program] = await sql<Program[]>`
    SELECT ${sql(programColumns)} FROM public.programs WHERE id = ${target}
  `;
  if (!program) throw new DomainError("NOT_FOUND");
  return program;
}

export async function createProgram(user: Account, input: unknown): Promise<Program> {
  requireRole(user, "coordinator");
  const { name, description } = validateInput(programInput, input);
  const createdAt = now();
  const sql = getDb();
  const [program] = await sql<Program[]>`
    INSERT INTO public.programs (name, description, created_by, created_at, updated_at)
    VALUES (${name}, ${description}, ${user.id}, ${createdAt}, ${createdAt})
    RETURNING ${sql(programColumns)}
  `;
  return program;
}

export async function updateProgram(user: Account, id: string, input: unknown): Promise<Program> {
  requireRole(user, "coordinator");
  const target = requireProgramId(id);
  const { name, description } = validateInput(programChanges, input);
  const sql = getDb();
  const [program] = await sql<Program[]>`
    UPDATE public.programs
    SET name = COALESCE(${name ?? null}, name),
        description = COALESCE(${description ?? null}, description),
        updated_at = ${now()}
    WHERE id = ${target}
    RETURNING ${sql(programColumns)}
  `;
  if (!program) throw new DomainError("NOT_FOUND");
  return program;
}

export async function setProgramArchived(
  user: Account, id: string, archived: boolean, input?: unknown,
): Promise<Program> {
  requireRole(user, "coordinator");
  const target = requireProgramId(id);
  validateInput(archiveInput, input);
  const changedAt = now();
  const sql = getDb();
  const [program] = await sql<Program[]>`
    UPDATE public.programs
    SET archived_at = CASE WHEN ${archived} THEN COALESCE(archived_at, ${changedAt}) ELSE NULL END,
        updated_at = CASE WHEN (archived_at IS NOT NULL) = ${archived} THEN updated_at ELSE ${changedAt} END
    WHERE id = ${target}
    RETURNING ${sql(programColumns)}
  `;
  if (!program) throw new DomainError("NOT_FOUND");
  return program;
}
