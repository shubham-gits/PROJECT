import { cache } from "react";
import { z } from "zod";

import type { Account } from "./auth/access.ts";
import { now } from "./clock.ts";
import { getDb } from "./db.ts";
import { DomainError } from "./errors.ts";
import { validateInput } from "./validation.ts";
import { volunteerWaitlistQuery } from "./waitlist.ts";

type ActivityItem = {
  id: string;
  kind: "program_created" | "program_joined" | "shift_signup";
  created_at: string;
  program_id: string;
  program_name: string;
  shift_id: string | null;
  location: string | null;
  volunteer_name: string | null;
  unread: boolean;
};

type WaitlistOffer = { id: string; program_name: string; location: string; starts_at: string; ends_at: string };
type ActivityFeed = { items: ActivityItem[]; offers: WaitlistOffer[]; unread: number };

const readInput = z.strictObject({ through: z.iso.datetime().transform(value => new Date(value)) });

export const getActivityAlerts = cache(async (actor: Account) => {
  const reference = now();
  const since = new Date(reference.getTime() - 7 * 86_400_000);
  const coordinator = actor.role === "coordinator";
  const sql = getDb();
  const offers = coordinator ? sql`'[]'::jsonb` : sql`(
    SELECT coalesce(jsonb_agg(available ORDER BY available.starts_at, available.id), '[]'::jsonb)
    FROM (${volunteerWaitlistQuery(sql, actor.id, reference)}) AS available WHERE available.offered
  )`;

  const [feed] = await sql<ActivityFeed[]>`
    WITH activity AS (
      SELECT 'program_created' AS kind, programs.id, programs.created_at, programs.id AS program_id,
        programs.name AS program_name, NULL::uuid AS shift_id, NULL::text AS location, NULL::text AS volunteer_name
      FROM public.programs
      WHERE programs.created_at BETWEEN ${since} AND ${reference}
        AND (${coordinator} OR programs.archived_at IS NULL)

      UNION ALL

      SELECT 'program_joined', members.user_id, members.created_at, programs.id, programs.name,
        NULL::uuid, NULL::text, volunteers.name
      FROM public.program_members AS members
      JOIN public.programs ON programs.id = members.program_id
      JOIN public.users AS volunteers ON volunteers.id = members.user_id
      WHERE members.created_at BETWEEN ${since} AND ${reference}
        AND (${coordinator} OR members.user_id = ${actor.id})

      UNION ALL

      SELECT 'shift_signup', events.id, events.created_at, programs.id, programs.name,
        shifts.id, shifts.location, volunteers.name
      FROM public.shift_events AS events
      JOIN public.shifts ON shifts.id = events.shift_id AND shifts.deleted_at IS NULL
      JOIN public.programs ON programs.id = shifts.program_id
      JOIN public.users AS volunteers ON volunteers.id = events.volunteer_id
      WHERE events.type = 'signup' AND events.created_at BETWEEN ${since} AND ${reference}
        AND (${coordinator} OR (events.volunteer_id = ${actor.id} AND EXISTS (
          SELECT 1 FROM public.program_members WHERE program_id = shifts.program_id AND user_id = ${actor.id}
        )))
    ), visible AS (
      SELECT activity.*, activity.created_at > coalesce(viewer.activity_alerts_read_at, '-infinity') AS unread
      FROM activity CROSS JOIN public.users AS viewer WHERE viewer.id = ${actor.id}
    )
    SELECT (SELECT coalesce(jsonb_agg(recent ORDER BY created_at DESC, kind, program_id, id), '[]'::jsonb)
            FROM (SELECT * FROM visible ORDER BY created_at DESC, kind, program_id, id LIMIT 30) AS recent) AS items,
           (SELECT count(*)::int FROM visible WHERE unread) AS unread,
           ${offers} AS offers
  `;
  return { ...feed, through: reference.toISOString() };
});

export async function markActivityAlertsRead(actor: Account, input: unknown): Promise<void> {
  const { through } = validateInput(readInput, input);
  if (through > now()) throw new DomainError("VALIDATION", "Refresh the alerts page and try again.");

  const sql = getDb();
  await sql`
    UPDATE public.users SET activity_alerts_read_at = greatest(activity_alerts_read_at, ${through}::timestamptz)
    WHERE id = ${actor.id}
  `;
}
