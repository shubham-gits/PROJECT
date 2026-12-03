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
const joinRequestDecision = z.strictObject({ volunteerId: z.uuid(), decision: z.enum(["approve", "decline"]) });

async function lockMembershipProgram(sql: postgres.TransactionSql, programId: string) {
  // Serialize request creation, review, manual addition and archive changes for this program.
  const [program] = await sql<{ archived_at: Date | null }[]>`
    SELECT archived_at FROM public.programs WHERE id = ${programId} FOR NO KEY UPDATE
  `;
  if (!program) throw new DomainError("NOT_FOUND");
  return program;
}

function insertMembership(sql: postgres.TransactionSql, programId: string, volunteerId: string, coordinatorId: string) {
  return sql<Pick<Member, "added_by" | "created_at">[]>`
    INSERT INTO public.program_members (program_id, user_id, added_by, created_at)
    VALUES (${programId}, ${volunteerId}, ${coordinatorId}, ${now()})
    ON CONFLICT (program_id, user_id) DO NOTHING
    RETURNING added_by, created_at
  `;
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
    await lockMembershipProgram(sql, programId);
    const [volunteer] = await sql<Account[]>`
      SELECT id, name, email, role FROM public.users WHERE email = ${email} FOR SHARE
    `;
    if (!volunteer) throw new DomainError("NOT_FOUND", "No account was found for that email.");
    if (volunteer.role !== "volunteer") {
      throw new DomainError("VALIDATION", "Only volunteer accounts can be added to a program.");
    }

    const [membership] = await insertMembership(sql, programId, volunteer.id, actor.id);
    if (!membership) throw new DomainError("ALREADY_A_MEMBER");
    await sql`DELETE FROM public.program_join_requests WHERE program_id = ${programId} AND volunteer_id = ${volunteer.id}`;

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

type DirectoryProgram = {
  id: string;
  name: string;
  description: string;
  archived_at: null;
  joined: boolean;
  request_status: "pending" | "declined" | null;
};

export async function listProgramDirectory(actor: Account): Promise<DirectoryProgram[]> {
  requireRole(actor, "volunteer");
  return getDb()<DirectoryProgram[]>`
    SELECT programs.id, programs.name, programs.description, programs.archived_at,
           members.user_id IS NOT NULL AS joined,
           CASE WHEN requests.volunteer_id IS NULL THEN NULL
                WHEN requests.declined_at IS NULL THEN 'pending' ELSE 'declined' END AS request_status
    FROM public.programs
    LEFT JOIN public.program_members AS members ON members.program_id = programs.id AND members.user_id = ${actor.id}
    LEFT JOIN public.program_join_requests AS requests ON requests.program_id = programs.id AND requests.volunteer_id = ${actor.id}
    WHERE programs.archived_at IS NULL
    ORDER BY programs.name, programs.id
  `;
}

export type ProgramJoinRequest = {
  program_id: string;
  program_name: string;
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  other_programs: { id: string; name: string; archived: boolean }[];
};

export async function listProgramJoinRequests(actor: Account): Promise<ProgramJoinRequest[]> {
  requireRole(actor, "coordinator");
  return getDb()<ProgramJoinRequest[]>`
    SELECT programs.id AS program_id, programs.name AS program_name, users.id AS volunteer_id,
           users.name AS volunteer_name, users.email AS volunteer_email,
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object('id', other.id, 'name', other.name, 'archived', other.archived_at IS NOT NULL)
                              ORDER BY other.name, other.id)
             FROM public.program_members AS members JOIN public.programs AS other ON other.id = members.program_id
             WHERE members.user_id = users.id AND other.id <> programs.id
           ), '[]'::jsonb) AS other_programs
    FROM public.program_join_requests AS requests
    JOIN public.programs ON programs.id = requests.program_id
    JOIN public.users ON users.id = requests.volunteer_id
    WHERE requests.declined_at IS NULL AND programs.archived_at IS NULL
    ORDER BY requests.created_at, programs.id, users.id
  `;
}

export async function requestProgramMembership(actor: Account, id: string): Promise<void> {
  requireRole(actor, "volunteer");
  const programId = requireProgramId(id);

  await tx(async (sql) => {
    const program = await lockMembershipProgram(sql, programId);
    if (program.archived_at) throw new DomainError("PROGRAM_ARCHIVED", "This program is no longer accepting join requests.");
    const [member] = await sql`
      SELECT 1 FROM public.program_members WHERE program_id = ${programId} AND user_id = ${actor.id}
    `;
    if (member) throw new DomainError("ALREADY_A_MEMBER");
    const [request] = await sql`
      INSERT INTO public.program_join_requests (program_id, volunteer_id, created_at)
      VALUES (${programId}, ${actor.id}, ${now()})
      ON CONFLICT (program_id, volunteer_id) DO NOTHING
      RETURNING volunteer_id
    `;
    if (!request) throw new DomainError("JOIN_REQUEST_EXISTS");
  });
}

export async function reviewProgramJoinRequest(actor: Account, id: string, input: unknown): Promise<void> {
  requireRole(actor, "coordinator");
  const programId = requireProgramId(id);
  const { volunteerId, decision } = validateInput(joinRequestDecision, input);

  await tx(async (sql) => {
    const program = await lockMembershipProgram(sql, programId);
    if (program.archived_at) throw new DomainError("PROGRAM_ARCHIVED", "Restore this program before reviewing join requests.");
    const [request] = decision === "approve"
      ? await sql`
          DELETE FROM public.program_join_requests
          WHERE program_id = ${programId} AND volunteer_id = ${volunteerId} AND declined_at IS NULL
          RETURNING volunteer_id
        `
      : await sql`
          UPDATE public.program_join_requests SET declined_at = ${now()}
          WHERE program_id = ${programId} AND volunteer_id = ${volunteerId} AND declined_at IS NULL
          RETURNING volunteer_id
        `;
    if (!request) throw new DomainError("NOT_FOUND", "This request is no longer pending.");
    if (decision === "approve") await insertMembership(sql, programId, volunteerId, actor.id);
  });
}
