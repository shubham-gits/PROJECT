import { ArrowRight, ArrowUpRight, BellRing, CalendarDays } from "lucide-react";
import Link from "next/link";

import { ShiftCalendarLink } from "@/components/shift-calendar-link";
import { ShiftStatus } from "@/components/shift-status";
import type { DashboardShift } from "@/server/dashboard";
import type { WaitlistedShift } from "@/server/waitlist";

type Props = {
  title: string;
  id: string;
  shifts: DashboardShift[];
  timeZone: string;
  empty: string;
  mode: "upcoming" | "available" | "alerts";
  link?: { label: string; href: string };
};

function ShiftSchedule({ shift, time }: { shift: Pick<DashboardShift, "starts_at" | "ends_at">; time: Intl.DateTimeFormat }) {
  return (
    <p className="mt-2 flex items-start gap-2 text-sm text-slate-600">
      <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {time.formatRange(shift.starts_at, shift.ends_at)}
    </p>
  );
}

export function DashboardWaitlist({ entries, timeZone }: { entries: WaitlistedShift[]; timeZone: string }) {
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });
  return (
    <section aria-labelledby="waitlist-title" className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 id="waitlist-title" className="text-xl font-semibold tracking-tight">Your waitlists</h2>
      <ul className="mt-2 divide-y divide-slate-200">
        {entries.map(shift => (
          <li key={shift.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <Link href={`/shifts/${shift.id}`} className="control-focus rounded-sm font-semibold wrap-anywhere text-emerald-900 underline underline-offset-4">
                {shift.location}
              </Link>
              <p className="mt-1 text-sm wrap-anywhere text-slate-600">{shift.program_name}</p>
              <ShiftSchedule shift={shift} time={time} />
            </div>
            {shift.offered ? (
              <Link href={`/shifts/${shift.id}`} aria-label={`Claim spot at ${shift.location}`} className="action-primary">Claim spot</Link>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Waiting</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NextShift({ shift, timeZone }: { shift?: DashboardShift; timeZone: string }) {
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  return (
    <section aria-labelledby="next-shift-title" className="min-w-0 rounded-2xl bg-white p-4 text-slate-900 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="next-shift-title" className="text-lg font-semibold tracking-tight">Next shift</h2>
        {shift && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">Signed up</span>}
      </div>
      {shift ? (
        <>
          <p className="mt-2 text-sm wrap-anywhere text-slate-600">{shift.program_name}</p>
          <Link href={`/shifts/${shift.id}`} className="control-focus mt-1 inline-flex items-start gap-1.5 rounded-sm text-xl font-semibold tracking-tight wrap-anywhere text-emerald-950 underline decoration-emerald-900/35 underline-offset-4 hover:decoration-emerald-900">
            {shift.location}<ArrowUpRight aria-hidden="true" className="mt-1.5 size-4 shrink-0" />
          </Link>
          <ShiftSchedule shift={shift} time={time} />
          <div className="mt-3"><ShiftCalendarLink shiftId={shift.id} /></div>
        </>
      ) : <p className="mt-2 text-sm text-slate-600">You have no upcoming shifts booked.</p>}
    </section>
  );
}

export function DashboardShiftList({ title, id, shifts, timeZone, empty, mode, link }: Props) {
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });
  const alerts = mode === "alerts";

  return (
    <section aria-labelledby={id} className={`min-w-0 rounded-2xl border p-4 sm:p-6 ${alerts ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}>
      {alerts ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-950">
              <BellRing aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2 id={id} className="text-xl font-semibold tracking-tight text-amber-950">{title}</h2>
              <p className="text-sm text-amber-950">Today through the next 3 days</p>
            </div>
          </div>
          {link && (
            <Link href={link.href} className="control-focus inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-amber-950 underline underline-offset-4 hover:bg-amber-100">
              {link.label}<ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          )}
        </div>
      ) : <h2 id={id} className="text-xl font-semibold tracking-tight">{title}</h2>}
      {shifts.length ? (
        <ul className={`mt-3 ${alerts ? "grid gap-2.5 md:grid-cols-3" : "divide-y divide-slate-200"}`}>
          {shifts.map(shift => {
            const remaining = shift.required_headcount - Number(shift.signup_count);
            return (
              <li key={shift.id} className={alerts ? "grid min-w-0 content-start justify-items-start gap-2 rounded-xl border border-amber-100 bg-white p-3.5" : "flex flex-wrap items-start justify-between gap-2 py-3"}>
                <div className="min-w-0">
                  <Link href={`/shifts/${shift.id}`} className="control-focus inline-flex items-start gap-1.5 rounded-sm font-semibold wrap-anywhere text-emerald-900 underline decoration-emerald-900/35 underline-offset-4">
                    {shift.location}<ArrowUpRight aria-hidden="true" className="mt-1 size-3.5 shrink-0" />
                  </Link>
                  <p className="mt-1 text-sm wrap-anywhere text-slate-600">{shift.program_name}</p>
                  <ShiftSchedule shift={shift} time={time} />
                </div>
                {mode === "upcoming" ? (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">Signed up</span>
                ) : alerts ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">{remaining} {remaining === 1 ? "volunteer" : "volunteers"} needed</span>
                ) : <ShiftStatus state={shift.state} />}
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-3 text-sm text-slate-600">{empty}</p>}
      {!alerts && link && <Link href={link.href} className="action-secondary mt-4">{link.label}</Link>}
    </section>
  );
}
