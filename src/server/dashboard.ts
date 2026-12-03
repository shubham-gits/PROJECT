import type postgres from "postgres";

import type { ShiftDisplayState } from "../lib/shift-state.ts";
import { requireRole, type Account } from "./auth/access.ts";
import { now, organizationTimeZone } from "./clock.ts";
import { getDb } from "./db.ts";
import { shiftDisplayState } from "./shift-display-state.ts";
import type { ShiftSummary } from "./shifts.ts";

type Dashboard = {
  weekStart: string;
  totals: { shifts: number; openShifts: number; signups: number; closedShifts: number };
  byState: Record<ShiftDisplayState, number>;
  byProgram: { id: string; name: string; shifts: number }[];
  weeklySignups: { weekStart: string; signups: number }[];
  nextShiftEnd: Date | null;
};

export type DashboardActivityMetric = "signups" | "closed";

type DashboardActivityRow = {
  id: string;
  location: string;
  program_name: string;
  starts_at: string;
  ends_at: string;
  closed_at: string | null;
  count: number;
};

function reportingScope(sql: postgres.Sql, actor: Account, zone: string, reference = now()) {
  return sql`
    current_week AS (
      SELECT date_trunc('week', ${reference}::timestamptz AT TIME ZONE ${zone})::date AS starts_on
    ), visible_programs AS (
      SELECT programs.id, programs.name
      FROM public.programs
      WHERE programs.archived_at IS NULL AND (${actor.role === "coordinator"} OR EXISTS (
        SELECT 1 FROM public.program_members
        WHERE program_id = programs.id AND user_id = ${actor.id}
      ))
    )
  `;
}

export type DashboardShift = Pick<ShiftSummary, "id" | "location" | "starts_at" | "ends_at" | "signup_count" | "required_headcount" | "state"> & {
  program_name: string;
};

export async function getVolunteerDashboardShifts(actor: Account) {
  requireRole(actor, "volunteer");
  const sql = getDb();
  const shifts = await sql<(DashboardShift & { joined: boolean })[]>`
    WITH eligible AS (
      SELECT shifts.id, programs.name AS program_name, shifts.location, shifts.starts_at, shifts.ends_at,
        shifts.signup_count, shifts.required_headcount, shifts.state, own_signup.id IS NOT NULL AS joined
      FROM public.program_members AS members
      JOIN public.programs ON programs.id = members.program_id AND programs.archived_at IS NULL
      JOIN public.shift_status AS shifts ON shifts.program_id = programs.id
      LEFT JOIN public.signups AS own_signup ON own_signup.shift_id = shifts.id
        AND own_signup.volunteer_id = members.user_id AND own_signup.status = 'active'
      WHERE members.user_id = ${actor.id} AND shifts.starts_at > ${now()} AND shifts.state <> 'closed'
        AND (own_signup.id IS NOT NULL OR (shifts.state IN ('open', 'partial') AND NOT EXISTS (
          SELECT 1 FROM public.signups AS conflict
          WHERE conflict.volunteer_id = members.user_id AND conflict.status = 'active'
            AND conflict.during && tstzrange(shifts.starts_at, shifts.ends_at, '[)')
        ) AND NOT EXISTS (
          SELECT 1 FROM public.shift_waitlist
          WHERE shift_id = shifts.id AND volunteer_id = members.user_id
        ) AND (
          SELECT count(*) FROM public.shift_waitlist_priority
          WHERE shift_id = shifts.id AND position <= shifts.required_headcount - shifts.signup_count
        ) < shifts.required_headcount - shifts.signup_count))
    ), ranked AS (
      SELECT eligible.*, row_number() OVER (PARTITION BY joined ORDER BY starts_at, id) AS position
      FROM eligible
    )
    SELECT id, program_name, location, starts_at, ends_at, signup_count, required_headcount, state, joined
    FROM ranked WHERE position <= 3 ORDER BY starts_at, id
  `;
  return {
    upcoming: shifts.filter(shift => shift.joined),
    available: shifts.filter(shift => !shift.joined),
  };
}

export async function getDashboard(actor: Account, reference = now()): Promise<Dashboard & { timeZone: string }> {
  const zone = organizationTimeZone();
  const sql = getDb();
  const [dashboard] = await sql<Dashboard[]>`
    WITH ${reportingScope(sql, actor, zone, reference)}, weekly_shifts AS (
      SELECT shifts.program_id, programs.name, shifts.ends_at, ${shiftDisplayState(sql, reference)} AS state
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
      (SELECT min(ends_at) FROM weekly_shifts WHERE state NOT IN ('past', 'closed')) AS "nextShiftEnd",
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
        'past', count(*) FILTER (WHERE state = 'past'),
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


export async function getDashboardActivity(actor: Account, metric: DashboardActivityMetric) {
  const zone = organizationTimeZone();
  const sql = getDb();
  const matching = metric === "signups"
    ? sql`
        SELECT shifts.id, shifts.location, programs.name AS program_name, shifts.starts_at, shifts.ends_at,
          NULL::timestamptz AS closed_at, count(*) AS count
        FROM public.signups
        JOIN public.shifts ON shifts.id = signups.shift_id AND shifts.deleted_at IS NULL
        JOIN visible_programs AS programs ON programs.id = shifts.program_id
        CROSS JOIN current_week AS week
        WHERE (signups.created_at AT TIME ZONE ${zone})::date BETWEEN week.starts_on AND week.starts_on + 6
        GROUP BY shifts.id, programs.name
      `
    : sql`
        SELECT shifts.id, shifts.location, programs.name AS program_name, shifts.starts_at, shifts.ends_at,
          shifts.closed_at, 1 AS count
        FROM public.shifts
        JOIN visible_programs AS programs ON programs.id = shifts.program_id
        CROSS JOIN current_week AS week
        WHERE shifts.deleted_at IS NULL
          AND (shifts.closed_at AT TIME ZONE ${zone})::date BETWEEN week.starts_on AND week.starts_on + 6
      `;
  const [activity] = await sql<{ weekStart: string; items: DashboardActivityRow[] }[]>`
    WITH ${reportingScope(sql, actor, zone)}, activity AS (${matching})
    SELECT to_char(week.starts_on, 'YYYY-MM-DD') AS "weekStart",
      coalesce((SELECT json_agg(activity ORDER BY coalesce(closed_at, starts_at), id) FROM activity), '[]'::json) AS items
    FROM current_week AS week
  `;
  return { ...activity, timeZone: zone };
}
