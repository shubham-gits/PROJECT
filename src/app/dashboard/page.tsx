import { ArrowRight, CalendarDays, CircleCheck, CircleDashed, FolderOpen, LayoutDashboard, Plus, Search, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { NavigationPending } from "@/components/navigation-pending";
import { RefreshAt } from "@/components/refresh-at";
import { ShiftStatus } from "@/components/shift-status";
import { accountDestination } from "@/lib/account-destination";
import { dashboardWeek } from "@/lib/dashboard-week";
import { loginHref, pagePath } from "@/lib/login-destination";
import { getAlertPreview } from "@/server/alerts";
import { getCurrentUser } from "@/server/auth/current-user";
import { now } from "@/server/clock";
import { getDashboard, getVolunteerDashboardShifts } from "@/server/dashboard";
import { getVolunteerWaitlist } from "@/server/waitlist";

import { DashboardShiftList, DashboardWaitlist, NextShift } from "./dashboard-shift-list";

export const metadata: Metadata = { title: "Dashboard | Volunteer Scheduling" };

const panel = "min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6";
const stateColors = {
  open: "bg-emerald-600",
  partial: "bg-amber-500",
  filled: "bg-blue-600",
  past: "bg-slate-400",
  closed: "bg-slate-700",
};
const states = ["open", "partial", "filled", "past", "closed"] as const;

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect(loginHref("/dashboard"));

  const reference = now();
  const coordinator = user.role === "coordinator";
  const [dashboard, preview, personal, waitlist] = await Promise.all([
    getDashboard(user, reference),
    coordinator ? getAlertPreview(user) : undefined,
    coordinator ? undefined : getVolunteerDashboardShifts(user),
    coordinator ? [] : getVolunteerWaitlist(user),
  ]);
  const alerts = preview?.items ?? [];
  const volunteerShifts = [...(personal?.upcoming ?? []), ...(personal?.available ?? []), ...waitlist];
  const { weekStart, timeZone, totals, byState, byProgram, weeklySignups, nextShiftEnd } = dashboard;
  const [nextShift, ...laterShifts] = personal?.upcoming ?? [];
  const { weekEnd, period } = dashboardWeek(weekStart, timeZone);
  const weekFilter = { from: weekStart, to: weekEnd };
  const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const number = new Intl.NumberFormat("en-GB");
  const peak = Math.max(1, ...weeklySignups.map(({ signups }) => signups));
  const shiftTotal = Math.max(1, totals.shifts);
  const metrics = [
    { label: "Shifts this week", value: totals.shifts, Icon: CalendarDays, href: pagePath("/shifts", { ...weekFilter, period: "all" }) },
    { label: "Open shifts this week", value: totals.openShifts, Icon: CircleDashed, href: pagePath("/shifts", { ...weekFilter, period: "current", state: "open" }) },
    { label: "Signups made this week", value: totals.signups, Icon: UsersRound, href: "/dashboard/activity/signups" },
    { label: "Shifts closed this week", value: totals.closedShifts, Icon: CircleCheck, href: "/dashboard/activity/closed" },
  ];
  const destinations = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: accountDestination(user.role), label: coordinator ? "Programs" : "My Programs", icon: FolderOpen },
    { href: "/shifts", label: "Find shifts", icon: Search },
  ];

  return (
    <div className="mx-auto grid max-w-[88rem] gap-6 px-5 py-7 sm:px-8 sm:py-10 xl:grid-cols-[12rem_minmax(0,1fr)]">
      <RefreshAt reference={reference} deadlines={[
        ...(nextShiftEnd ? [nextShiftEnd] : []),
        ...alerts.map(shift => shift.ends_at),
        ...volunteerShifts.map(shift => shift.starts_at),
      ]} />
      <nav aria-label="Dashboard navigation" className="sticky top-5 hidden self-start rounded-2xl border border-slate-200 bg-white p-2 xl:grid">
        {destinations.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={href === "/dashboard" ? "page" : undefined} className="control-focus relative flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-emerald-50 aria-[current=page]:bg-emerald-100 aria-[current=page]:text-emerald-950">
            <Icon aria-hidden="true" className="size-4 shrink-0" />{label}
            <NavigationPending />
          </Link>
        ))}
      </nav>
      <main className="min-w-0">
        {coordinator ? (
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Coordinator Dashboard</h1>
              <p className="mt-2 text-sm text-slate-600">{period}</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/shifts/new" className="action-primary gap-2"><Plus aria-hidden="true" className="size-4" />Create shift</Link>
              <Link href="/programs" className="action-secondary gap-2"><FolderOpen aria-hidden="true" className="size-4" />Manage programs</Link>
            </div>
          </header>
        ) : (
          <header className="grid items-center gap-5 rounded-3xl bg-linear-to-br from-emerald-950 to-emerald-900 p-5 text-white sm:p-8 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] md:gap-7">
            <div className="min-w-0">
              <h1 className="text-3xl font-semibold tracking-tight lg:text-5xl">Volunteer Dashboard</h1>
              <p className="mt-2 text-base wrap-anywhere text-emerald-50">Welcome, {user.name}.</p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Link href="/shifts" className="control-focus inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-50 focus-visible:outline-white">
                  <Search aria-hidden="true" className="size-4" />Find shifts
                </Link>
                <Link href="/my-programs" className="control-focus inline-flex min-h-11 items-center rounded-lg border border-emerald-300/50 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-white">My Programs</Link>
              </div>
            </div>
            <NextShift shift={nextShift} timeZone={timeZone} />
          </header>
        )}

        {coordinator && (
          <div className="mt-5">
            <DashboardShiftList title="Understaffed shifts" id="dashboard-alerts-title" shifts={alerts} timeZone={timeZone} empty="No understaffed shifts in the alert window." mode="alerts" link={{ href: "/alerts?view=staffing", label: "View all alerts" }} />
          </div>
        )}

        {waitlist.length > 0 && <DashboardWaitlist entries={waitlist} timeZone={timeZone} />}

        {personal && (
          <div className={`mt-5 grid items-start gap-5 ${laterShifts.length ? "md:grid-cols-2" : ""}`}>
            {laterShifts.length > 0 && <DashboardShiftList title="More upcoming shifts" id="upcoming-title" shifts={laterShifts} timeZone={timeZone} empty="No additional upcoming shifts." mode="upcoming" />}
            <DashboardShiftList title="Available shifts in your programs" id="available-title" shifts={personal.available} timeZone={timeZone} empty="There are no upcoming shifts available in your active programs." mode="available" link={{ href: "/shifts", label: "Browse all shifts" }} />
          </div>
        )}

        <section aria-labelledby={coordinator ? undefined : "volunteer-reports"} className="mt-7">
          {!coordinator && (
            <header className="mb-4">
              <h2 id="volunteer-reports" className="text-2xl font-semibold tracking-tight">Weekly overview</h2>
              <p className="mt-1 text-sm text-slate-600">{period}</p>
            </header>
          )}

          <dl aria-label="Weekly totals" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {metrics.map(({ label, value, Icon, href }) => (
              <div key={label} className={`${panel} relative grid content-start gap-1 hover:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-800`}>
                <dt className="row-start-2">
                  <Link href={href} prefetch={false} className="flex items-center justify-between gap-1.5 rounded-sm text-sm font-semibold text-emerald-900 focus:outline-none after:absolute after:inset-0">
                    {label}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                  </Link>
                </dt>
                <dd className="row-start-1 flex items-start justify-between gap-2">
                  <span className="min-w-0 text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-4xl">{number.format(value)}</span>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-900 sm:size-9">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section aria-labelledby="weekly-signups-title" className={panel}>
              <h2 id="weekly-signups-title" className="text-xl font-semibold tracking-tight">Weekly signups</h2>
              <p className="mt-1 text-sm text-slate-600">Eight weeks, including the current week.</p>
              <ol role="list" aria-label="Signups by week, earliest first" className="mt-5 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 gap-y-3 sm:grid-cols-8 sm:gap-x-3">
                {weeklySignups.map(({ weekStart: start, signups }) => (
                  <li key={start} className="col-span-3 grid grid-cols-subgrid items-center text-sm sm:col-span-1 sm:grid-cols-1 sm:grid-rows-[1.5rem_8rem_auto] sm:place-items-center sm:gap-2 sm:text-center">
                    <time dateTime={start} aria-current={start === weekStart ? "true" : undefined} className={`leading-tight sm:row-start-3 sm:self-start ${start === weekStart ? "font-semibold text-emerald-900" : "text-slate-600"}`}>
                      {shortDate.format(new Date(`${start}T00:00:00Z`))}
                    </time>
                    <div aria-hidden="true" className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 sm:row-start-2 sm:h-full sm:items-end sm:justify-center sm:rounded-none sm:border-b sm:border-slate-200 sm:bg-transparent">
                      <div
                        className={`h-full w-(--signup-share) rounded-full sm:h-(--signup-share) sm:w-4/5 sm:max-w-12 sm:rounded-t-sm sm:rounded-b-none ${start === weekStart ? "bg-emerald-800" : "bg-emerald-500"}`}
                        style={{ "--signup-share": `${(signups / peak) * 100}%` } as CSSProperties}
                      />
                    </div>
                    <span className="text-right font-semibold wrap-anywhere tabular-nums text-slate-900 sm:row-start-1 sm:text-center">
                      {number.format(signups)}<span className="sr-only"> signups</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <section aria-labelledby="fill-state-title" className={panel}>
              <h2 id="fill-state-title" className="text-xl font-semibold tracking-tight">Shifts by status</h2>
              <dl className="mt-4 space-y-3">
                {states.map((state) => (
                  <div key={state} className="relative flex items-center justify-between gap-3 pb-3.5 text-sm">
                    <dt><ShiftStatus state={state} /></dt>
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
          </div>

          <section aria-labelledby="program-breakdown-title" className={`${panel} mt-5`}>
            <h2 id="program-breakdown-title" className="text-xl font-semibold tracking-tight">Shifts by program</h2>
            {coordinator && byProgram.length > 0 && <p className="mt-1 text-sm text-slate-600">Programs with shifts scheduled this week.</p>}
            {byProgram.length ? (
              <ul role="list" className="mt-2 divide-y divide-slate-200">
                {byProgram.map(({ id, name, shifts }) => (
                  <li key={id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                    <Link href={`/programs/${id}`} className="control-focus min-w-0 rounded-sm font-semibold wrap-break-word text-emerald-800 underline underline-offset-4">{name}</Link>
                    <span className="shrink-0 tabular-nums text-slate-700">{number.format(shifts)} {shifts === 1 ? "shift" : "shifts"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-3 space-y-3 text-sm text-slate-600">
                <p>{coordinator ? "No shifts this week in active programs." : "No shifts this week in your programs."}</p>
                <Link href={coordinator ? "/programs" : "/my-programs"} className="action-secondary">
                  {coordinator ? "Manage programs" : "View your programs"}
                </Link>
              </div>
            )}
          </section>
        </section>
      </main>
    </div>
  );
}
