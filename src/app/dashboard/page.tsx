import { CalendarDays, CircleCheck, CircleDashed, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { shiftLabels } from "@/lib/shift-state";
import { getCurrentUser } from "@/server/auth/current-user";
import { getDashboard } from "@/server/dashboard";

export const metadata: Metadata = { title: "Dashboard | Volunteer Scheduling" };

const panel = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6";
const stateColors = {
  open: "bg-slate-400",
  partial: "bg-amber-500",
  filled: "bg-emerald-600",
  closed: "bg-slate-700",
};
const states = ["open", "partial", "filled", "closed"] as const;

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { weekStart, timeZone, totals, byState, byProgram, weeklySignups } = await getDashboard(user);
  const weekFrom = new Date(`${weekStart}T00:00:00Z`);
  const weekThrough = new Date(weekFrom);
  weekThrough.setUTCDate(weekThrough.getUTCDate() + 6);
  // Week dates already represent local calendar dates in the reporting zone.
  const dateRange = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const number = new Intl.NumberFormat("en-GB");
  const peak = Math.max(1, ...weeklySignups.map(({ signups }) => signups));
  const shiftTotal = Math.max(1, totals.shifts);
  const metrics = [
    { label: "Shifts this week", value: totals.shifts, Icon: CalendarDays },
    { label: "Open shifts this week", value: totals.openShifts, Icon: CircleDashed },
    { label: "Signups made this week", value: totals.signups, Icon: UsersRound },
    { label: "Shifts closed this week", value: totals.closedShifts, Icon: CircleCheck },
  ];

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <header>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Dashboard</h1>
        <p className="mt-2 text-sm text-slate-600">{dateRange.formatRange(weekFrom, weekThrough)} · {timeZone}</p>
      </header>

      <dl aria-label="Weekly totals" className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {metrics.map(({ label, value, Icon }) => (
          <div key={label} className={`${panel} flex flex-col gap-3`}>
            <dt className="flex items-start justify-between gap-1.5 text-sm font-medium text-slate-700 sm:gap-3">
              <span>{label}</span>
              <Icon aria-hidden="true" className="size-4 shrink-0 text-emerald-800 sm:size-5" />
            </dt>
            <dd className="mt-auto text-3xl font-semibold tracking-tight break-all tabular-nums sm:text-4xl">{number.format(value)}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="weekly-signups-title" className={`${panel} mt-5`}>
        <h2 id="weekly-signups-title" className="text-xl font-semibold tracking-tight">Weekly signups</h2>
        <p className="mt-1 text-sm text-slate-600">Eight weeks, including the current week.</p>
        <ol role="list" aria-label="Signups by week, earliest first" className="mt-5 grid grid-cols-8 gap-1.5 sm:gap-5">
          {weeklySignups.map(({ weekStart: start, signups }) => (
            <li key={start} className="grid min-w-0 grid-rows-[1.25rem_7.5rem_auto] place-items-center gap-1.5 text-center sm:grid-rows-[1.25rem_10rem_auto] sm:gap-2">
              <span className="text-xs font-semibold break-all tabular-nums text-slate-900 sm:text-sm">
                {number.format(signups)}<span className="sr-only"> signups for week of</span>
              </span>
              <div aria-hidden="true" className="flex h-full w-full items-end justify-center border-b border-slate-200">
                <div
                  className={`w-4/5 max-w-14 rounded-t-sm ${start === weekStart ? "bg-emerald-800" : "bg-emerald-400"}`}
                  style={{ height: `${(signups / peak) * 100}%` }}
                />
              </div>
              <time dateTime={start} className={`self-start text-[11px] leading-tight sm:text-sm ${start === weekStart ? "font-semibold text-emerald-900" : "text-slate-600"}`}>
                {shortDate.formatToParts(new Date(`${start}T00:00:00Z`)).map(({ type, value }) => (
                  <span key={type} className={type === "month" ? "block sm:inline" : undefined}>{value}</span>
                ))}
              </time>
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <section aria-labelledby="fill-state-title" className={panel}>
          <h2 id="fill-state-title" className="text-xl font-semibold tracking-tight">Shifts by fill state</h2>
          <dl className="mt-4 space-y-4">
            {states.map((state) => (
              <div key={state} className="relative flex items-baseline justify-between gap-3 pb-3.5 text-sm">
                <dt className="font-medium text-slate-700">{shiftLabels[state]}</dt>
                <dd className="font-semibold tabular-nums">
                  {number.format(byState[state])}
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2 overflow-hidden rounded-full bg-slate-100">
                    <span className={`block h-full rounded-full ${stateColors[state]}`} style={{ width: `${(byState[state] / shiftTotal) * 100}%` }} />
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="program-breakdown-title" className={panel}>
          <h2 id="program-breakdown-title" className="text-xl font-semibold tracking-tight">Shifts by program</h2>
          {byProgram.length ? (
            <ul role="list" className="mt-2 divide-y divide-slate-200">
              {byProgram.map(({ id, name, shifts }) => (
                <li key={id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                  <Link href={`/programs/${id}`} className="min-w-0 rounded-sm font-semibold wrap-break-word text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">{name}</Link>
                  <span className="shrink-0 tabular-nums text-slate-700">{number.format(shifts)} {shifts === 1 ? "shift" : "shifts"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-600">No shifts scheduled this week.</p>
          )}
        </section>
      </div>
    </main>
  );
}
