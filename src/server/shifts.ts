import postgres from "postgres";
import { z } from "zod";

import { requireRole, type Account } from "./auth/access.ts";
import { now, organizationTimeZone } from "./clock.ts";
import { getDb, tx } from "./db.ts";
import { DomainError } from "./errors.ts";
import { requireProgramId } from "./programs.ts";
import { validateInput } from "./validation.ts";

type Shift = {
  id: string;
  program_id: string;
  starts_at: Date;
  ends_at: Date;
  duration_minutes: number;
  location: string;
  required_headcount: number;
  created_by: string;
  created_at: Date;
};

type ShiftState = "open" | "partial" | "filled" | "closed";

type ProgramShift = Pick<Shift, "id" | "starts_at" | "ends_at" | "duration_minutes" | "location" | "required_headcount"> & {
  start_date: string;
  start_time: string;
  signup_count: string;
  state: ShiftState;
};

const shiftInput = z.strictObject({
  date: z.iso.date("Enter a valid date.").refine((date) => !date.startsWith("0000-"), "Enter a valid year."),
  startTime: z.iso.time({ precision: -1, error: "Enter a valid start time." }),
  durationMinutes: z.int32().positive("Enter a positive duration in minutes."),
  location: z.string().trim().min(1, "Enter a location.").max(200, "Enter at most 200 characters."),
  requiredHeadcount: z.int32().positive("Enter a positive number of volunteers."),
});
const shiftChanges = shiftInput.partial().refine(
  (changes) => Object.values(changes).some((value) => value !== undefined),
  "Provide at least one shift field to update.",
);
const deleteInput = z.strictObject({}).optional();
const shiftIdInput = z.uuid();
const shiftColumns = [
  "id", "program_id", "starts_at", "ends_at", "duration_minutes", "location", "required_headcount",
  "created_by", "created_at",
];

function requireShiftId(id: string): string {
  const target = shiftIdInput.safeParse(id);
  if (!target.success) throw new DomainError("NOT_FOUND");
  return target.data;
}

async function lockShift(sql: postgres.TransactionSql, shiftId: string) {
  await sql`SET LOCAL lock_timeout = '5s'`;
  await sql`SET LOCAL statement_timeout = '8s'`;
  const [shift] = await sql<(Shift & { closed_at: Date | null })[]>`
    SELECT ${sql(shiftColumns)}, closed_at
    FROM public.shifts
    WHERE id = ${shiftId} AND deleted_at IS NULL
    FOR UPDATE
  `;
  if (!shift) throw new DomainError("NOT_FOUND");
  return shift;
}

async function resolveStart(
  sql: postgres.TransactionSql, date: string | undefined, time: string | undefined, previousStart: Date | null = null,
) {
  const zone = organizationTimeZone();
  const [timing] = await sql<{ starts_at: Date; valid: boolean }[]>`
    WITH previous AS (
      SELECT ${previousStart}::timestamptz AT TIME ZONE ${zone} AS wall_time
    ), local_time AS (
      SELECT COALESCE(${date ?? null}::text::date, wall_time::date)
           + COALESCE(${time ?? null}::text::time, wall_time::time) AS wall_time
      FROM previous
    )
    SELECT wall_time AT TIME ZONE ${zone} AS starts_at,
           ((wall_time AT TIME ZONE ${zone}) AT TIME ZONE ${zone}) = wall_time AS valid
    FROM local_time
  `;
  if (!timing.valid) {
    throw new DomainError("VALIDATION", undefined, {
      startTime: ["This start time does not exist in the organization’s time zone on that date."],
    });
  }
  return timing.starts_at;
}

export async function listProgramShifts(actor: Account, id: string): Promise<ProgramShift[]> {
  const programId = requireProgramId(id);
  const zone = organizationTimeZone();
  const sql = getDb();
  return sql<ProgramShift[]>`
    SELECT id, starts_at, ends_at, duration_minutes, location, required_headcount, signup_count, state,
           to_char(starts_at AT TIME ZONE ${zone}, 'YYYY-MM-DD') AS start_date,
           to_char(starts_at AT TIME ZONE ${zone}, 'HH24:MI') AS start_time
    FROM public.shift_status
    WHERE program_id = ${programId} AND (
      ${actor.role === "coordinator"} OR EXISTS (
        SELECT 1 FROM public.program_members WHERE program_id = ${programId} AND user_id = ${actor.id}
      )
    )
    ORDER BY starts_at, id
  `;
}

export async function createShift(actor: Account, id: string, input: unknown): Promise<Shift> {
  requireRole(actor, "coordinator");
  const programId = requireProgramId(id);
  const { date, startTime, durationMinutes, location, requiredHeadcount } = validateInput(shiftInput, input);

  return tx(async (sql) => {
    await sql`SET LOCAL lock_timeout = '5s'`;
    await sql`SET LOCAL statement_timeout = '8s'`;
    const [program] = await sql`SELECT id FROM public.programs WHERE id = ${programId} FOR KEY SHARE`;
    if (!program) throw new DomainError("NOT_FOUND");

    const startsAt = await resolveStart(sql, date, startTime);
    const createdAt = now();
    const [shift] = await sql<Shift[]>`
      INSERT INTO public.shifts (
        program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by,
        created_at, updated_at
      )
      VALUES (
        ${programId}, ${startsAt}, ${startsAt}::timestamptz + ${durationMinutes}::int * interval '1 minute',
        ${durationMinutes}, ${location}, ${requiredHeadcount}, ${actor.id}, ${createdAt}, ${createdAt}
      )
      ON CONFLICT (program_id, starts_at) WHERE deleted_at IS NULL DO NOTHING
      RETURNING ${sql(shiftColumns)}
    `;
    if (!shift) throw new DomainError("SHIFT_ALREADY_EXISTS");

    await sql`
      INSERT INTO public.shift_events (shift_id, type, actor_id, created_at)
      VALUES (${shift.id}, 'created', ${actor.id}, ${createdAt})
    `;
    return shift;
  });
}

export async function updateShift(actor: Account, id: string, input: unknown): Promise<Shift> {
  requireRole(actor, "coordinator");
  const shiftId = requireShiftId(id);
  const { date, startTime, durationMinutes, location, requiredHeadcount } = validateInput(shiftChanges, input);

  try {
    return await tx(async (sql) => {
      const current = await lockShift(sql, shiftId);
      if (current.closed_at) throw new DomainError("SHIFT_CLOSED");

      // Read the count after acquiring the same row lock used by signup and cancellation.
      const [before] = await sql<{ state: ShiftState; count: number }[]>`
        SELECT state, signup_count::int AS count FROM public.shift_status WHERE id = ${shiftId}
      `;
      if (requiredHeadcount !== undefined && requiredHeadcount < before.count) {
        throw new DomainError("HEADCOUNT_BELOW_SIGNUPS", `The required headcount must be at least ${before.count} for the active signups.`);
      }

      const startsAt = date !== undefined || startTime !== undefined
        ? await resolveStart(sql, date, startTime, current.starts_at)
        : null;
      const duration = durationMinutes ?? current.duration_minutes;
      const changedAt = now();
      const [updated] = await sql<Shift[]>`
        UPDATE public.shifts
        SET starts_at = COALESCE(${startsAt}::timestamptz, starts_at),
            ends_at = COALESCE(${startsAt}::timestamptz, starts_at) + ${duration}::int * interval '1 minute',
            duration_minutes = ${duration},
            location = COALESCE(${location ?? null}, location),
            required_headcount = COALESCE(${requiredHeadcount ?? null}, required_headcount),
            updated_at = ${changedAt}
        WHERE id = ${shiftId}
        RETURNING ${sql(shiftColumns)}
      `;
      await sql`
        INSERT INTO public.shift_events (shift_id, type, actor_id, created_at)
        VALUES (${shiftId}, 'updated', ${actor.id}, ${changedAt})
      `;

      const [{ state }] = await sql<{ state: ShiftState }[]>`
        SELECT state FROM public.shift_status WHERE id = ${shiftId}
      `;
      if (state !== before.state) {
        await sql`
          INSERT INTO public.shift_events (shift_id, type, actor_id, from_state, to_state, created_at)
          VALUES (${shiftId}, 'state_changed', ${actor.id}, ${before.state}, ${state}, ${changedAt})
        `;
        if (before.state === "filled" && state === "partial") {
          const zone = organizationTimeZone();
          await sql`
            WITH today AS (
              SELECT (${changedAt}::timestamptz AT TIME ZONE ${zone})::date AS day
            )
            DELETE FROM public.alert_dismissals USING today
            WHERE shift_id = ${shiftId} AND ${updated.ends_at}::timestamptz > ${changedAt}::timestamptz
              AND (${updated.starts_at}::timestamptz AT TIME ZONE ${zone})::date BETWEEN day AND day + 3
          `;
        }
      }
      return updated;
    });
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      if (error.code === "23P01" && error.constraint_name === "no_overlap") {
        throw new DomainError("OVERLAP", "This time would overlap another shift for a signed-up volunteer.");
      }
      if (error.code === "23505" && error.constraint_name === "shifts_program_start_unique") {
        throw new DomainError("SHIFT_ALREADY_EXISTS");
      }
    }
    throw error;
  }
}

export async function deleteShift(actor: Account, id: string, input?: unknown): Promise<void> {
  requireRole(actor, "coordinator");
  const shiftId = requireShiftId(id);
  validateInput(deleteInput, input);

  await tx(async (sql) => {
    const shift = await lockShift(sql, shiftId);
    if (shift.closed_at) {
      const [activeSignup] = await sql`
        SELECT 1 FROM public.signups WHERE shift_id = ${shiftId} AND status = 'active' LIMIT 1
      `;
      if (activeSignup) {
        throw new DomainError("SHIFT_CLOSED", "This closed shift has signups that must be kept.");
      }
    }

    const deletedAt = now();
    await sql`
      UPDATE public.shifts SET deleted_at = ${deletedAt}, updated_at = ${deletedAt}
      WHERE id = ${shiftId}
    `;
    await sql`
      WITH cancelled AS (
        UPDATE public.signups
        SET status = 'cancelled', cancelled_by = ${actor.id}, cancelled_at = ${deletedAt}
        WHERE shift_id = ${shiftId} AND status = 'active'
        RETURNING id, volunteer_id
      )
      INSERT INTO public.shift_events (shift_id, type, actor_id, volunteer_id, signup_id, note, created_at)
      SELECT ${shiftId}::uuid, 'cancellation', ${actor.id}::uuid, volunteer_id, id,
             'Shift deleted.', ${deletedAt}::timestamptz
      FROM cancelled
    `;
  });
}
