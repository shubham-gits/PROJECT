import Link from "next/link";

import { RefreshAt } from "@/components/refresh-at";
import { getActivityAlerts } from "@/server/activity-alerts";
import type { Account } from "@/server/auth/access";
import { organizationTimeZone } from "@/server/clock";

import { MarkActivityRead } from "./mark-activity-read";

export async function ActivityAlerts({ user }: { user: Account }) {
  const { items, offers, unread, through } = await getActivityAlerts(user);
  const coordinator = user.role === "coordinator";
  const time = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: organizationTimeZone(),
  });

  return (
    <div className="space-y-6">
      {offers.length > 0 && (
        <section aria-labelledby="waitlist-offers" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6">
          <RefreshAt reference={new Date(through)} deadlines={offers.map(offer => new Date(offer.starts_at))} />
          <h2 id="waitlist-offers" className="text-xl font-semibold text-emerald-950">Waitlist openings</h2>
          <ul className="mt-3 divide-y divide-emerald-200">
            {offers.map(offer => (
              <li key={offer.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <h3 className="font-semibold wrap-break-word text-emerald-950">A spot opened at {offer.location}</h3>
                  <p className="mt-1 text-sm text-emerald-900">
                    {offer.program_name} · {time.formatRange(new Date(offer.starts_at), new Date(offer.ends_at))}
                  </p>
                </div>
                <Link href={`/shifts/${offer.id}#shift-signup-action`} className="action-primary" aria-label={`Claim spot at ${offer.location}`}>Claim spot</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="recent-activity" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="recent-activity" className="text-xl font-semibold">Recent activity</h2>
            {unread > 0 && <p className="mt-1 text-sm text-slate-600">{unread} unread</p>}
          </div>
          {unread > 0 && <MarkActivityRead through={through} />}
        </div>
        {items.length ? (
          <ul className="mt-4 divide-y divide-slate-200">
            {items.map(item => {
              const subject = coordinator ? item.volunteer_name : "You";
              const title = item.kind === "program_created" ? `New program · ${item.program_name}`
                : item.kind === "program_joined" ? `${subject} joined ${item.program_name}`
                : `${coordinator ? `${subject}’s signup` : "Your signup"} · ${item.location}`;
              const browse = item.kind === "program_created" && !coordinator;
              const href = browse ? "/my-programs?view=browse" : item.shift_id ? `/shifts/${item.shift_id}` : `/programs/${item.program_id}`;
              return (
                <li key={`${item.kind}:${item.program_id}:${item.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="font-semibold wrap-break-word">{title}</h3>
                      {item.unread && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">New</span>}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {item.shift_id && <>{item.program_name} · </>}
                      <time dateTime={item.created_at}>{time.format(new Date(item.created_at))}</time>
                    </p>
                  </div>
                  <Link href={href} className="control-focus rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4">
                    {browse ? "Browse programs" : item.shift_id ? "View shift" : "View program"}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-4 text-sm text-slate-600">No program or signup activity in the last 7 days.</p>}
      </section>
    </div>
  );
}
