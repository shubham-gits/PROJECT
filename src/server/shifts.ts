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

type ProgramShift = Pick<Shift, "id" | "starts_at" | "ends_at" | "location" | "required_headcount"> & {
  signup_count: string;
  state: "open" | "partial" | "filled" | "closed";
};

const shiftInput = z.strictObject({
  date: z.iso.date("Enter a valid date.").refine((date) => !date.startsWith("0000-"), "Enter a valid year."),
  startTime: z.iso.time({ precision: -1, error: "Enter a valid start time." }),
  durationMinutes: z.int32().positive("Enter a positive duration in minutes."),
  location: z.string().trim().min(1, "Enter a location.").max(200, "Enter at most 200 characters."),
  requiredHeadcount: z.int32().positive("Enter a positive number of volunteers."),
});

export async function listProgramShifts(actor: Account, id: string): Promise<ProgramShift[]> {
  const programId = requireProgramId(id);
  const sql = getDb();
  return sql<ProgramShift[]>`
    SELECT id, starts_at, ends_at, location, required_headcount, signup_count, state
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
  const zone = organizationTimeZone();

  return tx(async (sql) => {
    await sql`SET LOCAL lock_timeout = '5s'`;
    await sql`SET LOCAL statement_timeout = '8s'`;
    const [program] = await sql`SELECT id FROM public.programs WHERE id = ${programId} FOR KEY SHARE`;
    if (!program) throw new DomainError("NOT_FOUND");

    const [timing] = await sql<{ starts_at: Date; valid: boolean }[]>`
      WITH local_time AS (
        SELECT ${date}::text::date + ${startTime}::text::time AS wall_time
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

    const createdAt = now();
    const [shift] = await sql<Shift[]>`
      INSERT INTO public.shifts (
        program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by,
        created_at, updated_at
      )
      VALUES (
        ${programId}, ${timing.starts_at}, ${timing.starts_at} + ${durationMinutes}::int * interval '1 minute',
        ${durationMinutes}, ${location}, ${requiredHeadcount}, ${actor.id}, ${createdAt}, ${createdAt}
      )
      ON CONFLICT (program_id, starts_at) WHERE deleted_at IS NULL DO NOTHING
      RETURNING id, program_id, starts_at, ends_at, duration_minutes, location, required_headcount,
                created_by, created_at
    `;
    if (!shift) throw new DomainError("SHIFT_ALREADY_EXISTS");

    await sql`
      INSERT INTO public.shift_events (shift_id, type, actor_id, created_at)
      VALUES (${shift.id}, 'created', ${actor.id}, ${createdAt})
    `;
    return shift;
  });
}
