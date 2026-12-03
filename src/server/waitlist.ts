import type postgres from "postgres";
import { z } from "zod";

import { requireRole, type Account } from "./auth/access.ts";
import { now } from "./clock.ts";
import { getDb, tx } from "./db.ts";
import { DomainError } from "./errors.ts";
import { lockShift, readShiftState, requireShiftId } from "./shifts.ts";
import { validateInput } from "./validation.ts";

export type WaitlistAvailability = { queued: boolean; offered: boolean; publicSpace: boolean };
export type WaitlistedShift = {
  id: string;
  program_name: string;
  location: string;
  starts_at: Date;
  ends_at: Date;
  offered: boolean;
};

const emptyInput = z.strictObject({}).optional();

export function waitlistAvailabilityQuery(
  sql: postgres.Sql | postgres.TransactionSql,
  shiftId: postgres.Fragment,
  volunteerId: string,
  remainingSpots: postgres.Fragment,
) {
  return sql`
    WITH offers AS (
      SELECT volunteer_id FROM public.shift_waitlist_priority
      WHERE shift_id = ${shiftId} AND position <= ${remainingSpots}
    )
    SELECT EXISTS (
      SELECT 1 FROM public.shift_waitlist WHERE shift_id = ${shiftId} AND volunteer_id = ${volunteerId}
    ) AS queued,
    EXISTS (SELECT 1 FROM offers WHERE volunteer_id = ${volunteerId}) AS offered,
    (SELECT count(*) FROM offers) < ${remainingSpots} AS "publicSpace"
  `;
}

export async function readWaitlistAvailability(
  sql: postgres.Sql | postgres.TransactionSql,
  shiftId: string,
  volunteerId: string,
  remainingSpots: number,
): Promise<WaitlistAvailability> {
  const [availability] = await sql<WaitlistAvailability[]>`
    ${waitlistAvailabilityQuery(sql, sql`${shiftId}`, volunteerId, sql`${remainingSpots}`)}
  `;
  return availability;
}

export function volunteerWaitlistQuery(sql: postgres.Sql, volunteerId: string, reference: Date) {
  return sql`
    SELECT shifts.id, programs.name AS program_name, shifts.location, shifts.starts_at, shifts.ends_at,
      coalesce(priority.position <= shifts.required_headcount - shifts.signup_count, false) AS offered
    FROM public.shift_waitlist AS entries
    JOIN public.shift_status AS shifts ON shifts.id = entries.shift_id
    JOIN public.programs AS programs ON programs.id = shifts.program_id
    JOIN public.program_members AS members ON members.program_id = shifts.program_id AND members.user_id = entries.volunteer_id
    LEFT JOIN public.shift_waitlist_priority AS priority
      ON priority.shift_id = shifts.id AND priority.volunteer_id = entries.volunteer_id
    WHERE entries.volunteer_id = ${volunteerId} AND shifts.starts_at > ${reference}
      AND shifts.state <> 'closed' AND programs.archived_at IS NULL
  `;
}

export async function getVolunteerWaitlist(actor: Account) {
  requireRole(actor, "volunteer");
  const sql = getDb();
  return sql<WaitlistedShift[]>`
    ${volunteerWaitlistQuery(sql, actor.id, now())}
    ORDER BY offered DESC, starts_at, id
  `;
}

export async function joinWaitlist(actor: Account, id: string, input?: unknown): Promise<void> {
  requireRole(actor, "volunteer");
  const shiftId = requireShiftId(id);
  validateInput(emptyInput, input);

  await tx(async (sql) => {
    const shift = await lockShift(sql, shiftId);
    const [program] = await sql<{ archived_at: Date | null; signed_up: boolean }[]>`
      SELECT programs.archived_at, EXISTS (
        SELECT 1 FROM public.signups
        WHERE shift_id = ${shiftId} AND volunteer_id = ${actor.id} AND status = 'active'
      ) AS signed_up
      FROM public.programs
      JOIN public.program_members AS members ON members.program_id = programs.id AND members.user_id = ${actor.id}
      WHERE programs.id = ${shift.program_id}
      FOR SHARE OF programs FOR KEY SHARE OF members
    `;
    if (!program) throw new DomainError("NOT_A_MEMBER", "Join the program before joining its waitlist.");
    if (program.archived_at) throw new DomainError("PROGRAM_ARCHIVED", "This program is archived. Its waitlist is paused.");
    if (shift.closed_at || shift.starts_at <= now()) throw new DomainError("WAITLIST_UNAVAILABLE");
    if (program.signed_up) throw new DomainError("ALREADY_SIGNED_UP");

    const { count } = await readShiftState(sql, shiftId);
    const availability = await readWaitlistAvailability(sql, shiftId, actor.id, shift.required_headcount - count);
    if (availability.queued) return;
    if (availability.publicSpace) throw new DomainError("WAITLIST_UNAVAILABLE", "A spot is available. You can sign up now.");
    await sql`INSERT INTO public.shift_waitlist (shift_id, volunteer_id, created_at) VALUES (${shiftId}, ${actor.id}, ${now()})`;
  });
}

export async function leaveWaitlist(actor: Account, id: string, input?: unknown): Promise<void> {
  requireRole(actor, "volunteer");
  const shiftId = requireShiftId(id);
  validateInput(emptyInput, input);

  await tx(async (sql) => {
    // Serialize placement changes with signups. A volunteer can only remove their own entry.
    const [shift] = await sql`
      SELECT id FROM public.shifts WHERE id = ${shiftId} AND EXISTS (
        SELECT 1 FROM public.shift_waitlist WHERE shift_id = ${shiftId} AND volunteer_id = ${actor.id}
      )
      FOR UPDATE
    `;
    if (shift) await sql`DELETE FROM public.shift_waitlist WHERE shift_id = ${shiftId} AND volunteer_id = ${actor.id}`;
  });
}
