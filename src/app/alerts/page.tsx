import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RefreshAt } from "@/components/refresh-at";
import { loginHref, pagePath } from "@/lib/login-destination";

import { listAlerts } from "@/server/alerts";
import type { Account } from "@/server/auth/access";
import { getCurrentUser } from "@/server/auth/current-user";
import { now, organizationTimeZone } from "@/server/clock";

import { ActivityAlerts } from "./activity-alerts";
import { AlertList } from "./alert-list";

export const metadata: Metadata = { title: "Alerts | Volunteer Scheduling" };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const { view } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(pagePath("/alerts", { view })));
  const staffing = view === "staffing";

  return (
    <main className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Alerts</h1>
      <nav aria-label="Alert views" className="my-5 flex flex-wrap gap-2">
        <Link href="/alerts" aria-current={staffing ? undefined : "page"} className={staffing ? "action-secondary" : "action-primary"}>Activity</Link>
        <Link href="/alerts?view=staffing" aria-current={staffing ? "page" : undefined} className={staffing ? "action-primary" : "action-secondary"}>Staffing</Link>
      </nav>
      {staffing ? <StaffingAlerts user={user} /> : <ActivityAlerts user={user} />}
    </main>
  );
}

async function StaffingAlerts({ user }: { user: Account }) {
  const timeZone = organizationTimeZone();
  const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });
  const localDate = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "numeric", day: "numeric", timeZone });
  const localDay = (value: Date) => {
    const parts = Object.fromEntries(localDate.formatToParts(value).map(({ type, value }) => [type, value]));
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000;
  };
  const reference = now();
  const today = localDay(reference);
  const alerts = await listAlerts(user);
  const items = alerts.map(({ id, location, program_name, starts_at, ends_at, required_headcount, signup_count, state }) => ({
    id,
    location,
    program: program_name,
    schedule: dateTime.formatRange(starts_at, ends_at),
    requiredHeadcount: required_headcount,
    signupCount: Number(signup_count),
    state,
    urgency: starts_at <= reference ? "In progress" : ["Today", "Tomorrow", "In 2 days", "In 3 days"][localDay(starts_at) - today],
  }));

  return (
    <>
      <RefreshAt reference={reference} deadlines={alerts.map(shift => shift.ends_at)} />
      <p className="text-sm leading-relaxed text-slate-600">
        Upcoming and in-progress shifts that need volunteers, from today through three days ahead in {timeZone}.
      </p>
      <AlertList items={items} coordinator={user.role === "coordinator"} />
    </>
  );
}
