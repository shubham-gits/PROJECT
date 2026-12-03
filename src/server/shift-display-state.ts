import type postgres from "postgres";

export function shiftDisplayState(sql: postgres.Sql, reference: Date) {
  return sql`CASE WHEN shifts.state <> 'closed' AND shifts.ends_at <= ${reference} THEN 'past' ELSE shifts.state END`;
}
