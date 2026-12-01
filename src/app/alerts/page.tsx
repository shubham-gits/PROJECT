import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { listAlerts } from "@/server/alerts";
import { getCurrentUser } from "@/server/auth/current-user";
import { organizationTimeZone } from "@/server/clock";

import { AlertList } from "./alert-list";

export const metadata: Metadata = { title: "Alerts | Volunteer Scheduling" };

export default async function AlertsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const timeZone = organizationTimeZone();
  const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });
  const alerts = await listAlerts(user);
  const items = alerts.map(({ id, location, program_name, starts_at, ends_at, required_headcount, signup_count, state }) => ({
    id,
    location,
    program: program_name,
    schedule: dateTime.formatRange(starts_at, ends_at),
    requiredHeadcount: required_headcount,
    signupCount: Number(signup_count),
    state,
  }));

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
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
