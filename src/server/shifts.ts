import postgres from "postgres";
import { z } from "zod";

import { withinAlertWindow } from "./alert-window.ts";
import { requireRole, type Account } from "./auth/access.ts";
import { now, organizationTimeZone } from "./clock.ts";
import { getDb, tx } from "./db.ts";
import { DomainError } from "./errors.ts";
import { requireProgramId } from "./programs.ts";
import { calendarDateInput, validateInput } from "./validation.ts";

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

export type ShiftState = "open" | "partial" | "filled" | "closed";

export type ShiftSummary = Pick<Shift, "id" | "starts_at" | "ends_at" | "duration_minutes" | "location" | "required_headcount"> & {
  signup_count: string;
  state: ShiftState;
};

type ProgramShift = ShiftSummary & { start_date: string; start_time: string };
type ShiftDetail = ShiftSummary & { program_id: string; program_name: string; archived_at: Date | null };
type ActiveSignup = { id: string; volunteer_id: string; name: string; email: string | null };
export type ShiftTimelineEvent = {
  id: string;
  type: "created" | "updated" | "signup" | "cancellation" | "state_changed" | "closed" | "note";
  created_at: Date;
  actor_name: string;
  volunteer_name: string | null;
  from_state: ShiftState | null;
  to_state: ShiftState | null;
  note: string | null;
};

export const shiftScheduleInput = z.strictObject({
  startTime: z.iso.time({ precision: -1, error: "Enter a valid start time." }),
  durationMinutes: z.int32().positive("Enter a positive duration in minutes."),
  location: z.string().trim().min(1, "Enter a location.").max(200, "Enter at most 200 characters."),
  requiredHeadcount: z.int32().positive("Enter a positive number of volunteers."),
});
const shiftInput = z.strictObject({ date: calendarDateInput, ...shiftScheduleInput.shape });
const shiftChanges = shiftInput.partial().refine(
  (changes) => Object.values(changes).some((value) => value !== undefined),
  "Provide at least one shift field to update.",
);
const emptyInput = z.strictObject({}).optional();
const noteInput = z.strictObject({
  note: z.string().trim().min(1, "Enter a note.").max(2000, "Enter at most 2,000 characters.")
    .refine((note) => !note.includes("\0"), "Enter a plain-text note."),
});
const shiftIdInput = z.uuid();
const shiftColumns = [
  "id", "program_id", "starts_at", "ends_at", "duration_minutes", "location", "required_headcount",
  "created_by", "created_at",
];

export function requireShiftId(id: string): string {
  const target = shiftIdInput.safeParse(id);
  if (!target.success) throw new DomainError("NOT_FOUND");
  return target.data;
}

export async function lockShift(sql: postgres.TransactionSql, shiftId: string) {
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

export async function readShiftState(sql: postgres.TransactionSql, shiftId: string) {
  const [current] = await sql<{ state: ShiftState; count: number }[]>`
    SELECT state, signup_count::int AS count FROM public.shift_status WHERE id = ${shiftId}
  `;
  return current;
}

export async function recordShiftStateChange(
  sql: postgres.TransactionSql,
  event: {
    shiftId: string; actorId: string; from: ShiftState; to: ShiftState; changedAt: Date;
    volunteerId?: string; signupId?: string;
  },
) {
  if (event.from === event.to) return;
  await sql`
    INSERT INTO public.shift_events (
      shift_id, type, actor_id, volunteer_id, signup_id, from_state, to_state, created_at
    )
    VALUES (
      ${event.shiftId}, 'state_changed', ${event.actorId}, ${event.volunteerId ?? null},
      ${event.signupId ?? null}, ${event.from}, ${event.to}, ${event.changedAt}
    )
  `;
}

export async function resetUnderstaffedDismissal(
  sql: postgres.TransactionSql, shift: Pick<Shift, "id" | "starts_at" | "ends_at">, changedAt: Date,
) {
  const window = withinAlertWindow(sql, sql`${shift.starts_at}::timestamptz`, sql`${shift.ends_at}::timestamptz`, changedAt);
  await sql`
    DELETE FROM public.alert_dismissals WHERE shift_id = ${shift.id} AND ${window}
  `;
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

export async function getShiftDetails(actor: Account, id: string) {
  const shiftId = requireShiftId(id);
  const coordinator = actor.role === "coordinator";
  const sql = getDb();
  const [shift] = await sql<ShiftDetail[]>`
    SELECT shifts.id, shifts.program_id, shifts.starts_at, shifts.ends_at, shifts.duration_minutes,
           shifts.location, shifts.required_headcount, shifts.signup_count, shifts.state,
           programs.name AS program_name, programs.archived_at
    FROM public.shift_status AS shifts
    JOIN public.programs ON programs.id = shifts.program_id
    WHERE shifts.id = ${shiftId} AND (
      ${coordinator} OR EXISTS (
        SELECT 1 FROM public.program_members WHERE program_id = shifts.program_id AND user_id = ${actor.id}
      )
    )
  `;
  if (!shift) throw new DomainError("NOT_FOUND");

  const [signups, events] = await Promise.all([
    sql<ActiveSignup[]>`
      SELECT signups.id, signups.volunteer_id, users.name,
             CASE WHEN ${coordinator} THEN users.email::text END AS email
      FROM public.signups
      JOIN public.users ON users.id = signups.volunteer_id
      WHERE signups.shift_id = ${shiftId} AND signups.status = 'active'
        AND (${coordinator} OR signups.volunteer_id = ${actor.id})
      ORDER BY users.name, signups.id
    `,
    sql<ShiftTimelineEvent[]>`
      SELECT events.id, events.type, events.created_at, actors.name AS actor_name,
             volunteers.name AS volunteer_name, events.from_state, events.to_state, events.note
      FROM public.shift_events AS events
      JOIN public.users AS actors ON actors.id = events.actor_id
      LEFT JOIN public.users AS volunteers ON volunteers.id = events.volunteer_id
      WHERE events.shift_id = ${shiftId}
      ORDER BY events.created_at,
               CASE events.type WHEN 'created' THEN 0 WHEN 'state_changed' THEN 2 ELSE 1 END,
               events.id
    `,
  ]);
  return { shift, signups, events };
}

export async function createShift(actor: Account, id: string, input: unknown): Promise<Shift> {
  requireRole(actor, "coordinator");
  const programId = requireProgramId(id);
  const { date, ...schedule } = validateInput(shiftInput, input);

  return tx(async (sql) => {
    await lockProgramForShiftCreation(sql, programId);
    const startsAt = await resolveStart(sql, date, schedule.startTime);
    const [shift] = await insertShifts(sql, programId, actor.id, [startsAt], schedule);
    if (!shift) throw new DomainError("SHIFT_ALREADY_EXISTS");
    return shift;
  });
}

export async function lockProgramForShiftCreation(sql: postgres.TransactionSql, programId: string) {
  await sql`SET LOCAL lock_timeout = '5s'`;
  await sql`SET LOCAL statement_timeout = '8s'`;
  const [program] = await sql<{ archived_at: Date | null }[]>`
    SELECT archived_at FROM public.programs WHERE id = ${programId} FOR SHARE
  `;
  if (!program) throw new DomainError("NOT_FOUND");
  if (program.archived_at) throw new DomainError("PROGRAM_ARCHIVED", "Restore the program before scheduling new shifts.");
}

export async function insertShifts(
  sql: postgres.TransactionSql,
  programId: string,
  actorId: string,
  starts: Date[],
  { durationMinutes, location, requiredHeadcount }: Omit<z.infer<typeof shiftScheduleInput>, "startTime">,
): Promise<Shift[]> {
  if (starts.length === 0) return [];
  const createdAt = now();
  const shifts = await sql<Shift[]>`
    INSERT INTO public.shifts (
      program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by,
      created_at, updated_at
    )
    SELECT ${programId}, slot.starts_at, slot.starts_at + ${durationMinutes}::int * interval '1 minute',
           ${durationMinutes}, ${location}, ${requiredHeadcount}, ${actorId}, ${createdAt}, ${createdAt}
    FROM unnest(${sql.array(starts)}::timestamptz[]) AS slot(starts_at)
    ORDER BY slot.starts_at
    ON CONFLICT (program_id, starts_at) WHERE deleted_at IS NULL DO NOTHING
    RETURNING ${sql(shiftColumns)}
  `;
  if (shifts.length > 0) {
    await sql`
      INSERT INTO public.shift_events ${sql(shifts.map(({ id }) => ({
        shift_id: id, type: "created", actor_id: actorId, created_at: createdAt,
      })))}
    `;
  }
  return shifts;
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
      const before = await readShiftState(sql, shiftId);
      if (requiredHeadcount !== undefined && requiredHeadcount < before.count) {
        throw new DomainError("HEADCOUNT_BELOW_SIGNUPS", `Enter a headcount of at least ${before.count} to cover the active signups.`);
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

      const { state } = await readShiftState(sql, shiftId);
      await recordShiftStateChange(sql, { shiftId, actorId: actor.id, from: before.state, to: state, changedAt });
      if (before.state === "filled" && state === "partial") {
        await resetUnderstaffedDismissal(sql, updated, changedAt);
      }
      return updated;
    });
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      if (error.code === "23P01" && error.constraint_name === "no_overlap") {
        throw new DomainError("OVERLAP", "A signed-up volunteer has another shift at the new time. Choose a different time.");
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
  validateInput(emptyInput, input);

  await tx(async (sql) => {
    const shift = await lockShift(sql, shiftId);
    if (shift.closed_at) {
      const [activeSignup] = await sql`
        SELECT 1 FROM public.signups WHERE shift_id = ${shiftId} AND status = 'active' LIMIT 1
      `;
      if (activeSignup) {
        throw new DomainError("SHIFT_CLOSED", "This closed shift has active signups. Keep the shift to preserve its roster.");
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

export async function closeShift(actor: Account, id: string, input?: unknown) {
  requireRole(actor, "coordinator");
  const shiftId = requireShiftId(id);
  validateInput(emptyInput, input);

  return tx(async (sql) => {
    const shift = await lockShift(sql, shiftId);
    if (shift.closed_at) throw new DomainError("SHIFT_CLOSED");
    const changedAt = now();
    if (changedAt < shift.ends_at) throw new DomainError("TOO_EARLY_TO_CLOSE");

    const before = await readShiftState(sql, shiftId);
    const [closed] = await sql<(Shift & { closed_at: Date; closed_by: string; updated_at: Date })[]>`
      UPDATE public.shifts SET closed_at = ${changedAt}, closed_by = ${actor.id}, updated_at = ${changedAt}
      WHERE id = ${shiftId}
      RETURNING ${sql(shiftColumns)}, closed_at, closed_by, updated_at
    `;
    await sql`
      INSERT INTO public.shift_events (shift_id, type, actor_id, created_at)
      VALUES (${shiftId}, 'closed', ${actor.id}, ${changedAt})
    `;
    await recordShiftStateChange(sql, { shiftId, actorId: actor.id, from: before.state, to: "closed", changedAt });
    return closed;
  });
}

export async function addShiftNote(actor: Account, id: string, input: unknown) {
  requireRole(actor, "coordinator");
  const shiftId = requireShiftId(id);
  const { note } = validateInput(noteInput, input);

  return tx(async (sql) => {
    await lockShift(sql, shiftId);
    const [event] = await sql<Pick<ShiftTimelineEvent, "id" | "type" | "created_at" | "note">[]>`
      INSERT INTO public.shift_events (shift_id, type, actor_id, note, created_at)
      VALUES (${shiftId}, 'note', ${actor.id}, ${note}, ${now()})
      RETURNING id, type, note, created_at
    `;
    return event;
  });
}
