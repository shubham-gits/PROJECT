import { z } from "zod";

import { requireRole, type Account } from "./auth/access.ts";
import { organizationTimeZone } from "./clock.ts";
import { tx } from "./db.ts";
import { DomainError } from "./errors.ts";
import { requireProgramId } from "./programs.ts";
import { insertShifts, lockProgramForShiftCreation, shiftScheduleInput } from "./shifts.ts";
import { calendarDateInput, validateInput } from "./validation.ts";

const maxDays = 366;
const millisecondsPerDay = 86_400_000;
const scheduleInput = shiftScheduleInput.extend({
  from: calendarDateInput,
  to: calendarDateInput,
  weekday: z.int32().min(1).max(7),
  holidays: z.array(calendarDateInput).max(maxDays).default([]),
});
type Occurrence = { date: string; starts_at: Date; holiday: boolean; valid: boolean };

export async function generateSchedule(actor: Account, id: string, input: unknown) {
  requireRole(actor, "coordinator");
  const programId = requireProgramId(id);
  const { from, to, weekday, holidays, ...shiftSchedule } = validateInput(scheduleInput, input);
  if (to < from) {
    throw new DomainError("VALIDATION", undefined, { to: ["The end date must be on or after the start date."] });
  }
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / millisecondsPerDay + 1;
  if (days > maxDays) {
    throw new DomainError("VALIDATION", undefined, { to: [`Choose a date range of up to ${maxDays} days.`] });
  }

  const zone = organizationTimeZone();
  return tx(async (sql) => {
    await lockProgramForShiftCreation(sql, programId);
    const occurrences = await sql<Occurrence[]>`
      WITH dates AS (
        SELECT ${from}::text::date + day_offset AS day
        FROM generate_series(0, ${days - 1}::int) AS offsets(day_offset)
      ), weekly AS (
        SELECT day, day + ${shiftSchedule.startTime}::text::time AS local_start
        FROM dates WHERE extract(isodow FROM day) = ${weekday}
      )
      SELECT to_char(day, 'YYYY-MM-DD') AS date,
             to_char(day, 'YYYY-MM-DD') = ANY(${sql.array(holidays)}::text[]) AS holiday,
             local_start AT TIME ZONE ${zone} AS starts_at,
             ((local_start AT TIME ZONE ${zone}) AT TIME ZONE ${zone}) = local_start AS valid
      FROM weekly ORDER BY day
    `;
    const invalid = occurrences.find(({ holiday, valid }) => !holiday && !valid);
    if (invalid) {
      throw new DomainError("VALIDATION", undefined, {
        startTime: [`This start time does not exist on ${invalid.date} in ${zone}.`],
      });
    }

    const starts = occurrences.filter(({ holiday }) => !holiday).map(({ starts_at }) => starts_at);
    const shifts = await insertShifts(sql, programId, actor.id, starts, shiftSchedule);
    const byStart = new Map(shifts.map((shift) => [shift.starts_at.getTime(), shift]));
    const created: Array<(typeof shifts)[number] & { date: string }> = [];
    const skipped: Array<{ date: string; reason: "holiday" | "already_exists" }> = [];
    for (const { date, holiday, starts_at } of occurrences) {
      const shift = byStart.get(starts_at.getTime());
      if (shift) created.push({ date, ...shift });
      else skipped.push({ date, reason: holiday ? "holiday" : "already_exists" });
    }
    return { created, skipped };
  });
}
