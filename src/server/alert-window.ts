import type postgres from "postgres";

import { organizationTimeZone } from "./clock.ts";

export function withinAlertWindow(
  sql: postgres.Sql | postgres.TransactionSql,
  startsAt: postgres.Fragment,
  endsAt: postgres.Fragment,
  reference: Date,
) {
  const zone = organizationTimeZone();
  return sql`
    ${endsAt} > ${reference}::timestamptz
    AND ((${startsAt} AT TIME ZONE ${zone})::date
         - (${reference}::timestamptz AT TIME ZONE ${zone})::date) BETWEEN 0 AND 3
  `;
}
