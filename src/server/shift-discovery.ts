import { z } from "zod";

import type { ShiftDisplayState } from "../lib/shift-state.ts";
import { requireVisibleProgram, type Account } from "./auth/access.ts";
import { now, organizationTimeZone } from "./clock.ts";
import { getDb } from "./db.ts";
import { shiftDisplayState } from "./shift-display-state.ts";
import type { ShiftSummary } from "./shifts.ts";
import { calendarDateInput, validateInput } from "./validation.ts";
import { waitlistAvailabilityQuery } from "./waitlist.ts";

type DiscoveryShift = Omit<ShiftSummary, "state"> & {
  program_id: string;
  program_name: string;
  state: ShiftDisplayState;
  waitlist: "join" | "queued" | "offered" | null;
};

const decimal = z.string().regex(/^[0-9]+$/, "Enter a whole number.").transform(Number);
const pageSizeError = "Choose a page size from 1 to 50.";
const filters = z.strictObject({
  q: z.string().trim().optional(),
  programId: z.uuid("Select a program.").optional(),
  state: z.enum(["open", "partial", "filled", "closed", "past"], "Choose an available shift status.").optional(),
  period: z.enum(["current", "past", "all"], "Choose a shift period.").optional(),
  from: calendarDateInput.optional(),
  to: calendarDateInput.optional(),
  sort: z.enum(["date", "start", "state"], "Sort by date, start time, or fill state.").default("date"),
  order: z.enum(["asc", "desc"], "Choose ascending or descending order.").default("asc"),
  page: decimal.pipe(z.int32("Enter a valid page number.").min(1, "Enter a page number of at least 1.")).default(1),
  pageSize: decimal.pipe(z.int32(pageSizeError).min(1, pageSizeError).max(50, pageSizeError)).default(20),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ["to"], message: "The end date must be on or after the start date.",
});

export async function discoverShifts(actor: Account, input: unknown = {}, reference = now()) {
  const { q, programId, state, period: selectedPeriod, from, to, sort, order, page, pageSize } = validateInput(filters, input);
  const period = selectedPeriod ?? (actor.role === "volunteer" ? "current" : "all");
  if (actor.role === "volunteer" && programId) await requireVisibleProgram(actor, programId);

  const zone = organizationTimeZone();
  const pattern = q ? `%${q.replace(/[!%_]/g, "!$&")}%` : undefined;
  const sql = getDb();
  const displayState = shiftDisplayState(sql, reference);
  const waitlist = actor.role === "coordinator" ? sql`NULL::text` : sql`
    CASE WHEN shifts.starts_at > ${reference} AND shifts.state <> 'closed' AND programs.archived_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.signups WHERE shift_id = shifts.id AND volunteer_id = ${actor.id} AND status = 'active'
      ) THEN (
        SELECT CASE WHEN offered THEN 'offered' WHEN queued THEN 'queued' WHEN NOT "publicSpace" THEN 'join' END
        FROM (${waitlistAvailabilityQuery(sql, sql`shifts.id`, actor.id, sql`shifts.required_headcount - shifts.signup_count`)}) AS availability
      ) END
  `;
  const sortBy = {
    date: sql`shifts.starts_at`,
    start: sql`(shifts.starts_at AT TIME ZONE ${zone})::time`,
    state: sql`CASE ${displayState} WHEN 'open' THEN 0 WHEN 'partial' THEN 1 WHEN 'filled' THEN 2 WHEN 'past' THEN 3 ELSE 4 END`,
  }[sort];
  const direction = order === "asc" ? sql`ASC` : sql`DESC`;
  const matchingShifts = sql`
    FROM public.shift_status AS shifts
    JOIN public.programs ON programs.id = shifts.program_id
    WHERE ${programId ? sql`programs.id = ${programId}` : sql`programs.archived_at IS NULL`}
    AND (${actor.role === "coordinator"} OR EXISTS (
      SELECT 1 FROM public.program_members WHERE program_id = shifts.program_id AND user_id = ${actor.id}
    ))
    ${pattern ? sql`AND (programs.name ILIKE ${pattern} ESCAPE '!' OR shifts.location ILIKE ${pattern} ESCAPE '!')` : sql``}
    ${state ? sql`AND ${displayState} = ${state}` : sql``}
    ${period === "current" ? sql`AND shifts.ends_at > ${reference} AND shifts.state <> 'closed'` : sql``}
    ${period === "past" ? sql`AND shifts.ends_at <= ${reference}` : sql``}
    ${from ? sql`AND shifts.starts_at >= (${from}::text::date::timestamp AT TIME ZONE ${zone})` : sql``}
    ${to ? sql`AND shifts.starts_at < ((${to}::text::date + 1)::timestamp AT TIME ZONE ${zone})` : sql``}
  `;
  const rows = await sql<(DiscoveryShift & { total: string })[]>`
    SELECT shifts.id, shifts.program_id, programs.name AS program_name,
           shifts.starts_at, shifts.ends_at, shifts.duration_minutes, shifts.location,
           shifts.required_headcount, shifts.signup_count, ${displayState} AS state,
           ${waitlist} AS waitlist, count(*) OVER () AS total
    ${matchingShifts}
    ORDER BY ${sortBy} ${direction}, shifts.id
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
  `;

  let total = rows.length > 0 ? Number(rows[0].total) : 0;
  if (rows.length === 0 && page > 1) {
    // An out-of-range page has no row to carry the window count.
    const [result] = await sql<{ total: string }[]>`SELECT count(*) AS total ${matchingShifts}`;
    total = Number(result.total);
  }
  const items: DiscoveryShift[] = rows.map((row) => {
    const item: DiscoveryShift & { total?: string } = { ...row };
    delete item.total;
    return item;
  });
  return { items, total, page, pageSize };
}
