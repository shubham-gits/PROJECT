import { requireRole, type Account } from "./auth/access.ts";
import { now } from "./clock.ts";
import { getDb } from "./db.ts";
import { DomainError } from "./errors.ts";
import { requireShiftId } from "./shifts.ts";

type CalendarShift = {
  id: string;
  program_name: string;
  location: string;
  starts_at: Date;
  ends_at: Date;
};

function calendarTime(value: Date) {
  return value.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

function calendarText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[;,]/g, "\\$&");
}

function foldCalendarLine(line: string) {
  let folded = "";
  let bytesOnLine = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (bytesOnLine + size > 75) {
      folded += "\r\n ";
      bytesOnLine = 1;
    }
    folded += character;
    bytesOnLine += size;
  }
  return folded;
}

export async function exportShiftCalendar(actor: Account, id: string) {
  requireRole(actor, "volunteer");
  const shiftId = requireShiftId(id);
  const reference = now();
  const sql = getDb();
  const [shift] = await sql<CalendarShift[]>`
    SELECT shifts.id, programs.name AS program_name, shifts.location, shifts.starts_at, shifts.ends_at
    FROM public.shifts
    JOIN public.programs ON programs.id = shifts.program_id
    JOIN public.program_members AS members ON members.program_id = programs.id AND members.user_id = ${actor.id}
    JOIN public.signups ON signups.shift_id = shifts.id
      AND signups.volunteer_id = members.user_id AND signups.status = 'active'
    WHERE shifts.id = ${shiftId} AND shifts.starts_at > ${reference}
      AND shifts.deleted_at IS NULL AND shifts.closed_at IS NULL AND programs.archived_at IS NULL
  `;
  if (!shift) throw new DomainError("NOT_FOUND");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Volunteer Scheduling//Shift Calendar//EN",
    "BEGIN:VEVENT",
    `UID:${shift.id}@volunteer-scheduling.invalid`,
    `DTSTAMP:${calendarTime(reference)}`,
    `DTSTART:${calendarTime(shift.starts_at)}`,
    `DTEND:${calendarTime(shift.ends_at)}`,
    `SUMMARY:${calendarText(shift.program_name)}`,
    `LOCATION:${calendarText(shift.location)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(foldCalendarLine).join("\r\n") + "\r\n";
}
