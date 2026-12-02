import { requireRole, type Account } from "./auth/access.ts";
import { getDb } from "./db.ts";
import { getProgram } from "./programs.ts";

type RosterRow = { name: string; email: string; total_hours: string };

function csvCell(value: string): string {
  const text = /^[=+@-]/.test(value.trimStart()) ? `'${value}` : value;
  return `"${text.replaceAll('"', '""')}"`;
}

export async function exportRoster(actor: Account, id: string): Promise<string> {
  requireRole(actor, "coordinator");
  const program = await getProgram(actor, id);
  const sql = getDb();
  const volunteers = await sql<RosterRow[]>`
    WITH signup_totals AS (
      SELECT signups.volunteer_id, sum(shifts.duration_minutes) AS minutes
      FROM public.shifts AS shifts
      JOIN public.signups AS signups ON signups.shift_id = shifts.id AND signups.status = 'active'
      WHERE shifts.program_id = ${program.id} AND shifts.deleted_at IS NULL
      GROUP BY signups.volunteer_id
    ), roster_volunteers AS (
      SELECT user_id FROM public.program_members WHERE program_id = ${program.id}
      UNION
      SELECT volunteer_id FROM signup_totals
    )
    SELECT users.name, users.email, round(coalesce(signup_totals.minutes, 0) / 60.0, 2)::text AS total_hours
    FROM roster_volunteers
    JOIN public.users AS users ON users.id = roster_volunteers.user_id
    LEFT JOIN signup_totals ON signup_totals.volunteer_id = roster_volunteers.user_id
    ORDER BY users.name, roster_volunteers.user_id
  `;
  const rows = volunteers.map(({ name, email, total_hours }) => `${csvCell(name)},${csvCell(email)},${total_hours}`);
  return ["Name,Email,Total hours", ...rows, ""].join("\r\n");
}
