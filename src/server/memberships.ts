import type postgres from "postgres";
import { z } from "zod";

import { requireRole, type Account } from "./auth/access.ts";
import { emailInput } from "./auth/credentials.ts";
import { now } from "./clock.ts";
import { getDb, tx } from "./db.ts";
import { DomainError } from "./errors.ts";
import { requireProgramId } from "./programs.ts";
import { validateInput } from "./validation.ts";

type Member = {
  user_id: string;
  name: string;
  email: string;
  added_by: string;
  created_at: Date;
};

const memberToAdd = z.strictObject({ email: emailInput });
const memberToRemove = z.strictObject({ userId: z.uuid("Select a volunteer to remove.") });

async function requireExistingProgram(sql: postgres.Sql | postgres.TransactionSql, programId: string) {
  const [program] = await sql`SELECT id FROM public.programs WHERE id = ${programId}`;
  if (!program) throw new DomainError("NOT_FOUND");
}

export async function listMembers(actor: Account, id: string): Promise<Member[]> {
  requireRole(actor, "coordinator");
  const programId = requireProgramId(id);
  const sql = getDb();
  const rows = await sql<(Member | { user_id: null })[]>`
    SELECT members.user_id, users.name, users.email, members.added_by, members.created_at
    FROM public.programs
    LEFT JOIN public.program_members AS members ON members.program_id = programs.id
    LEFT JOIN public.users AS users ON users.id = members.user_id
    WHERE programs.id = ${programId}
    ORDER BY users.name, members.user_id
  `;
  if (!rows.length) throw new DomainError("NOT_FOUND");
  return rows.filter((row): row is Member => row.user_id !== null);
}

export async function addMember(actor: Account, id: string, input: unknown): Promise<Member> {
  requireRole(actor, "coordinator");
  const programId = requireProgramId(id);
  const { email } = validateInput(memberToAdd, input);

  return tx(async (sql) => {
    await requireExistingProgram(sql, programId);
    const [volunteer] = await sql<Account[]>`
      SELECT id, name, email, role FROM public.users WHERE email = ${email} FOR SHARE
    `;
    if (!volunteer) throw new DomainError("NOT_FOUND", "No account was found for that email.");
    if (volunteer.role !== "volunteer") {
      throw new DomainError("VALIDATION", "Only volunteer accounts can be added to a program.");
    }

    const [membership] = await sql<Pick<Member, "added_by" | "created_at">[]>`
      INSERT INTO public.program_members (program_id, user_id, added_by, created_at)
      VALUES (${programId}, ${volunteer.id}, ${actor.id}, ${now()})
      ON CONFLICT (program_id, user_id) DO NOTHING
      RETURNING added_by, created_at
    `;
    if (!membership) throw new DomainError("ALREADY_A_MEMBER");

    return { ...membership, user_id: volunteer.id, name: volunteer.name, email: volunteer.email };
  });
}

export async function removeMember(actor: Account, id: string, input: unknown): Promise<void> {
  requireRole(actor, "coordinator");
  const programId = requireProgramId(id);
  const { userId } = validateInput(memberToRemove, input);

  await tx(async (sql) => {
    await sql`SET LOCAL lock_timeout = '5s'`;
    // Signup transactions must hold FOR KEY SHARE on this row through their insert.
    const [membership] = await sql`
      SELECT user_id FROM public.program_members
      WHERE program_id = ${programId} AND user_id = ${userId}
      FOR UPDATE
    `;
    if (!membership) throw new DomainError("NOT_FOUND", "This volunteer is not a member of the program.");

    const [{ has_upcoming }] = await sql<{ has_upcoming: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM public.signups AS signups
        JOIN public.shifts AS shifts ON shifts.id = signups.shift_id
        WHERE signups.volunteer_id = ${userId}
          AND signups.status = 'active'
          AND shifts.program_id = ${programId}
          AND shifts.deleted_at IS NULL
          AND shifts.ends_at > ${now()}
      ) AS has_upcoming
    `;
    if (has_upcoming) throw new DomainError("MEMBER_HAS_UPCOMING_SIGNUPS");

    await sql`
      DELETE FROM public.shift_waitlist AS entries USING public.shifts AS shifts
      WHERE entries.shift_id = shifts.id AND entries.volunteer_id = ${userId} AND shifts.program_id = ${programId}
    `;
    await sql`DELETE FROM public.program_members WHERE program_id = ${programId} AND user_id = ${userId}`;
  });
}
