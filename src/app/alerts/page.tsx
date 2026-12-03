import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RefreshAt } from "@/components/refresh-at";
import { loginHref } from "@/lib/login-destination";

import { listAlerts } from "@/server/alerts";
import { getCurrentUser } from "@/server/auth/current-user";
import { now, organizationTimeZone } from "@/server/clock";

import { AlertList } from "./alert-list";

export const metadata: Metadata = { title: "Alerts | Volunteer Scheduling" };

export default async function AlertsPage() {
  const user = await getCurrentUser();
  if (!user) redirect(loginHref("/alerts"));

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
    <main className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10">
      <RefreshAt reference={reference} deadlines={alerts.map(shift => shift.ends_at)} />
      <header>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Alerts</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Upcoming and in-progress shifts that need volunteers, from today through three days ahead in {timeZone}.
        </p>
      </header>
      <AlertList items={items} coordinator={user.role === "coordinator"} />
    </main>
  );
}
