import type { Account } from "./auth/access.ts";
import { now, organizationTimeZone } from "./clock.ts";
import { getDb } from "./db.ts";
import type { ShiftState } from "./shifts.ts";

type Dashboard = {
  weekStart: string;
  totals: { shifts: number; openShifts: number; signups: number; closedShifts: number };
  byState: Record<ShiftState, number>;
  byProgram: { id: string; name: string; shifts: number }[];
  weeklySignups: { weekStart: string; signups: number }[];
};

export async function getDashboard(actor: Account): Promise<Dashboard & { timeZone: string }> {
  const zone = organizationTimeZone();
  const sql = getDb();
  const [dashboard] = await sql<Dashboard[]>`
    WITH current_week AS (
      SELECT date_trunc('week', ${now()}::timestamptz AT TIME ZONE ${zone})::date AS starts_on
    ), visible_programs AS (
      SELECT programs.id, programs.name
      FROM public.programs
      WHERE programs.archived_at IS NULL AND (${actor.role === "coordinator"} OR EXISTS (
        SELECT 1 FROM public.program_members
        WHERE program_id = programs.id AND user_id = ${actor.id}
      ))
    ), weekly_shifts AS (
      SELECT shifts.program_id, programs.name, shifts.state
      FROM public.shift_status AS shifts
      JOIN visible_programs AS programs ON programs.id = shifts.program_id
      CROSS JOIN current_week AS week
      WHERE (shifts.starts_at AT TIME ZONE ${zone})::date BETWEEN week.starts_on AND week.starts_on + 6
    ), signup_totals AS (
      SELECT date_trunc('week', signups.created_at AT TIME ZONE ${zone})::date AS starts_on,
             count(*) AS signups
      FROM public.signups
      JOIN public.shifts ON shifts.id = signups.shift_id AND shifts.deleted_at IS NULL
      JOIN visible_programs AS programs ON programs.id = shifts.program_id
      CROSS JOIN current_week AS week
      WHERE (signups.created_at AT TIME ZONE ${zone})::date BETWEEN week.starts_on - 49 AND week.starts_on + 6
      GROUP BY 1
    ), weeks AS (
      SELECT week.starts_on + offsets.week_offset * 7 AS starts_on
      FROM current_week AS week CROSS JOIN generate_series(-7, 0) AS offsets(week_offset)
    )
    SELECT to_char(week.starts_on, 'YYYY-MM-DD') AS "weekStart",
      json_build_object(
        'shifts', (SELECT count(*) FROM weekly_shifts),
        'openShifts', (SELECT count(*) FROM weekly_shifts WHERE state = 'open'),
        'signups', coalesce((SELECT signups FROM signup_totals WHERE starts_on = week.starts_on), 0),
        'closedShifts', (
          SELECT count(*) FROM public.shifts
          JOIN visible_programs AS programs ON programs.id = shifts.program_id
          WHERE shifts.deleted_at IS NULL
            AND (shifts.closed_at AT TIME ZONE ${zone})::date BETWEEN week.starts_on AND week.starts_on + 6
        )
      ) AS totals,
      (SELECT json_build_object(
        'open', count(*) FILTER (WHERE state = 'open'),
        'partial', count(*) FILTER (WHERE state = 'partial'),
        'filled', count(*) FILTER (WHERE state = 'filled'),
        'closed', count(*) FILTER (WHERE state = 'closed')
      ) FROM weekly_shifts) AS "byState",
      (SELECT coalesce(json_agg(program ORDER BY program.name, program.id), '[]'::json)
       FROM (SELECT program_id AS id, name, count(*) AS shifts FROM weekly_shifts GROUP BY program_id, name) AS program
      ) AS "byProgram",
      (SELECT json_agg(
        json_build_object('weekStart', to_char(weeks.starts_on, 'YYYY-MM-DD'), 'signups', coalesce(signup_totals.signups, 0))
        ORDER BY weeks.starts_on
      ) FROM weeks LEFT JOIN signup_totals USING (starts_on)) AS "weeklySignups"
    FROM current_week AS week
  `;
  return { ...dashboard, timeZone: zone };
}
