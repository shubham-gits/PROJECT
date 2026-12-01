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
  const members = await sql<RosterRow[]>`
    WITH signup_totals AS (
      SELECT signups.volunteer_id, sum(shifts.duration_minutes) AS minutes
      FROM public.shifts AS shifts
      JOIN public.signups AS signups ON signups.shift_id = shifts.id AND signups.status = 'active'
      WHERE shifts.program_id = ${program.id} AND shifts.deleted_at IS NULL
      GROUP BY signups.volunteer_id
    )
    SELECT users.name, users.email, round(coalesce(signup_totals.minutes, 0) / 60.0, 2)::text AS total_hours
    FROM public.program_members AS members
    JOIN public.users AS users ON users.id = members.user_id
    LEFT JOIN signup_totals ON signup_totals.volunteer_id = members.user_id
    WHERE members.program_id = ${program.id}
    ORDER BY users.name, members.user_id
  `;
  const rows = members.map(({ name, email, total_hours }) => `${csvCell(name)},${csvCell(email)},${total_hours}`);
  return ["Name,Email,Total hours", ...rows, ""].join("\r\n");
}
