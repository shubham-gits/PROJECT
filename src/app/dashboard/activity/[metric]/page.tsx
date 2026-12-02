import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { dashboardWeek } from "@/lib/dashboard-week";
import { loginHref } from "@/lib/login-destination";
import { getCurrentUser } from "@/server/auth/current-user";
import { getDashboardActivity } from "@/server/dashboard";

export const metadata: Metadata = { title: "Weekly activity | Volunteer Scheduling" };

export default async function DashboardActivityPage({ params }: { params: Promise<{ metric: string }> }) {
  const { metric } = await params;
  if (metric !== "signups" && metric !== "closed") notFound();

  const user = await getCurrentUser();
  if (!user) redirect(loginHref(`/dashboard/activity/${metric}`));

  const { weekStart, items, timeZone } = await getDashboardActivity(user, metric);
  const { period } = dashboardWeek(weekStart, timeZone);
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });
  const number = new Intl.NumberFormat("en-GB");
  const signups = metric === "signups";
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const noun = signups ? "signup" : "shift";

  return (
    <main className="mx-auto max-w-5xl px-5 py-7 sm:px-8 sm:py-10">
      <Link href="/dashboard" className="control-focus rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4">Back to dashboard</Link>
      <header className="my-5">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{signups ? "Signups made this week" : "Shifts closed this week"}</h1>
        <p className="mt-2 text-sm text-slate-600">{period}</p>
        <p className="mt-2 font-semibold">{number.format(total)} {total === 1 ? noun : `${noun}s`}{signups ? "" : " closed"}</p>
        {signups && <p className="mt-2 text-sm text-slate-600">Grouped by shift. Includes signups that were later cancelled.</p>}
      </header>
      {items.length ? (
        <ul aria-label={signups ? "Signups by shift" : "Shift closures"} className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {items.map(item => (
            <li key={item.id} className="flex flex-wrap justify-between gap-2 p-4 sm:p-5">
              <div className="min-w-0">
                <h2 className="font-semibold wrap-anywhere">
                  <Link href={`/shifts/${item.id}`} className="control-focus rounded-sm text-emerald-800 underline underline-offset-4">{item.location}</Link>
                </h2>
                <p className="mt-1 text-sm wrap-anywhere text-slate-600">{item.program_name}</p>
                <p className="mt-1 text-sm text-slate-600">{time.formatRange(new Date(item.starts_at), new Date(item.ends_at))}</p>
              </div>
              {item.closed_at ? (
                <p className="text-sm font-semibold text-slate-700">Closed <time dateTime={item.closed_at}>{time.format(new Date(item.closed_at))}</time></p>
              ) : (
                <p className="text-sm font-semibold text-emerald-900">{number.format(item.count)} {item.count === 1 ? "signup" : "signups"}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-600">
          {signups ? "No signups were made this week in your visible programs." : "No shifts were closed this week in your visible programs."}
        </p>
      )}
    </main>
  );
}
