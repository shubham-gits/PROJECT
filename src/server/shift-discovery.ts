import { z } from "zod";

import { visibleProgramIds, type Account } from "./auth/access.ts";
import { organizationTimeZone } from "./clock.ts";
import { getDb } from "./db.ts";
import { DomainError } from "./errors.ts";
import type { ShiftSummary } from "./shifts.ts";
import { calendarDateInput, validateInput } from "./validation.ts";

type DiscoveryShift = ShiftSummary & { program_id: string; program_name: string };

const decimal = z.string().regex(/^[0-9]+$/, "Enter a whole number.").transform(Number);
const pageSizeError = "Choose a page size from 1 to 50.";
const filters = z.strictObject({
  q: z.string().trim().optional(),
  programId: z.uuid("Select a program.").optional(),
  state: z.enum(["open", "partial", "filled", "closed"], "Choose an available fill state.").optional(),
  from: calendarDateInput.optional(),
  to: calendarDateInput.optional(),
  sort: z.enum(["date", "start", "state"], "Sort by date, start time, or fill state.").default("date"),
  order: z.enum(["asc", "desc"], "Choose ascending or descending order.").default("asc"),
  page: decimal.pipe(z.int32("Enter a valid page number.").min(1, "Enter a page number of at least 1.")).default(1),
  pageSize: decimal.pipe(z.int32(pageSizeError).min(1, pageSizeError).max(50, pageSizeError)).default(20),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ["to"], message: "The end date must be on or after the start date.",
});

export async function discoverShifts(actor: Account, input: unknown = {}) {
  const { q, programId, state, from, to, sort, order, page, pageSize } = validateInput(filters, input);
  const visibleIds = actor.role === "volunteer" ? await visibleProgramIds(actor) : undefined;
  if (visibleIds && programId && !visibleIds.includes(programId.toLowerCase())) throw new DomainError("NOT_FOUND");
  if (visibleIds?.length === 0) return { items: [], total: 0, page, pageSize };

  const zone = organizationTimeZone();
  const pattern = q ? `%${q.replace(/[!%_]/g, "!$&")}%` : undefined;
  const sql = getDb();
  const sortBy = {
    date: sql`shifts.starts_at`,
    start: sql`(shifts.starts_at AT TIME ZONE ${zone})::time`,
    state: sql`CASE shifts.state WHEN 'open' THEN 0 WHEN 'partial' THEN 1 WHEN 'filled' THEN 2 ELSE 3 END`,
  }[sort];
  const direction = order === "asc" ? sql`ASC` : sql`DESC`;
  const matchingShifts = sql`
    FROM public.shift_status AS shifts
    JOIN public.programs ON programs.id = shifts.program_id
    WHERE ${programId ? sql`programs.id = ${programId}` : sql`programs.archived_at IS NULL`}
    ${visibleIds ? sql`AND shifts.program_id IN ${sql(visibleIds)}` : sql``}
    ${pattern ? sql`AND (programs.name ILIKE ${pattern} ESCAPE '!' OR shifts.location ILIKE ${pattern} ESCAPE '!')` : sql``}
    ${state ? sql`AND shifts.state = ${state}` : sql``}
    ${from ? sql`AND shifts.starts_at >= (${from}::text::date::timestamp AT TIME ZONE ${zone})` : sql``}
    ${to ? sql`AND shifts.starts_at < ((${to}::text::date + 1)::timestamp AT TIME ZONE ${zone})` : sql``}
  `;
  const rows = await sql<(DiscoveryShift & { total: string })[]>`
    SELECT shifts.id, shifts.program_id, programs.name AS program_name,
           shifts.starts_at, shifts.ends_at, shifts.duration_minutes, shifts.location,
           shifts.required_headcount, shifts.signup_count, shifts.state, count(*) OVER () AS total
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
