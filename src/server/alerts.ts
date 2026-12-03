import type postgres from "postgres";
import { cache } from "react";
import { z } from "zod";

import { withinAlertWindow } from "./alert-window.ts";
import { requireRole, type Account } from "./auth/access.ts";
import { now } from "./clock.ts";
import { getDb, tx } from "./db.ts";
import { lockShift, requireShiftId, type ShiftSummary } from "./shifts.ts";
import { validateInput } from "./validation.ts";

type AlertShift = Omit<ShiftSummary, "state"> & {
  state: "open" | "partial";
  program_id: string;
  program_name: string;
};

const dismissInput = z.strictObject({}).optional();
function alertColumns(sql: postgres.Sql) {
  return sql`shifts.id, shifts.program_id, programs.name AS program_name, shifts.starts_at,
             shifts.ends_at, shifts.duration_minutes, shifts.location, shifts.required_headcount, shifts.signup_count, shifts.state`;
}

function matchingAlerts(sql: postgres.Sql | postgres.TransactionSql, actor: Account, reference: Date) {
  const window = withinAlertWindow(sql, sql`shifts.starts_at`, sql`shifts.ends_at`, reference);
  return sql`
    FROM public.shift_status AS shifts
    JOIN public.programs ON programs.id = shifts.program_id
    WHERE programs.archived_at IS NULL AND shifts.state IN ('open', 'partial')
      AND ${window}
      AND (${actor.role === "coordinator"} OR EXISTS (
        SELECT 1 FROM public.program_members
        WHERE program_id = shifts.program_id AND user_id = ${actor.id}
      ))
      AND NOT EXISTS (
        SELECT 1 FROM public.alert_dismissals WHERE shift_id = shifts.id
      )
  `;
}

export async function listAlerts(actor: Account, limit?: number): Promise<AlertShift[]> {
  const sql = getDb();
  return sql<AlertShift[]>`
    SELECT ${alertColumns(sql)}
    ${matchingAlerts(sql, actor, now())}
    ORDER BY shifts.starts_at, shifts.id
    LIMIT ${limit ?? null}
  `;
}

export async function countAlerts(actor: Account): Promise<number> {
  const sql = getDb();
  const [result] = await sql<{ total: string }[]>`SELECT count(*) AS total ${matchingAlerts(sql, actor, now())}`;
  return Number(result.total);
}

// The coordinator dashboard and shared header use the same request-scoped preview.
export const getAlertPreview = cache(async (actor: Account) => {
  const sql = getDb();
  const rows = await sql<(AlertShift & { total: number })[]>`
    SELECT ${alertColumns(sql)}, count(*) OVER ()::int AS total
    ${matchingAlerts(sql, actor, now())}
    ORDER BY shifts.starts_at, shifts.id LIMIT 3
  `;
  return { items: rows, total: rows[0]?.total ?? 0 };
});

export async function dismissAlert(actor: Account, id: string, input?: unknown): Promise<void> {
  requireRole(actor, "coordinator");
  const shiftId = requireShiftId(id);
  validateInput(dismissInput, input);

  await tx(async (sql) => {
    // Use the same lock as signup and cancellation before checking current eligibility.
    await lockShift(sql, shiftId);
    const dismissedAt = now();
    await sql`
      INSERT INTO public.alert_dismissals (shift_id, dismissed_by, dismissed_at)
      SELECT shifts.id, ${actor.id}::uuid, ${dismissedAt}::timestamptz
      ${matchingAlerts(sql, actor, dismissedAt)}
        AND shifts.id = ${shiftId}
      ON CONFLICT (shift_id) DO NOTHING
    `;
  });
}
