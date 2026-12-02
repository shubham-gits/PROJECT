import { ArrowUpRight, CalendarDays } from "lucide-react";
import Link from "next/link";

import { ShiftStatus } from "@/components/shift-status";
import type { DashboardShift } from "@/server/dashboard";

type Props = {
  title: string;
  id: string;
  shifts: DashboardShift[];
  timeZone: string;
  empty: string;
  mode: "upcoming" | "available" | "alerts";
  link?: { label: string; href: string };
};

export function DashboardShiftList({ title, id, shifts, timeZone, empty, mode, link }: Props) {
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  return (
    <section aria-labelledby={id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 id={id} className="text-xl font-semibold tracking-tight">{title}</h2>
      {shifts.length ? (
        <ul className="mt-3 divide-y divide-slate-200">
          {shifts.map(shift => {
            const remaining = shift.required_headcount - Number(shift.signup_count);
            return (
              <li key={shift.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="min-w-0">
                  <Link href={`/shifts/${shift.id}`} className="control-focus inline-flex items-start gap-1.5 rounded-sm font-semibold wrap-anywhere text-emerald-900 underline decoration-emerald-900/35 underline-offset-4">
                    {shift.location}<ArrowUpRight aria-hidden="true" className="mt-1 size-3.5 shrink-0" />
                  </Link>
                  <p className="mt-1 text-sm wrap-anywhere text-slate-600">{shift.program_name}</p>
                  <p className="mt-2 flex items-start gap-2 text-sm text-slate-600">
                    <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {time.formatRange(shift.starts_at, shift.ends_at)}
                  </p>
                </div>
                {mode === "upcoming" ? (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">Signed up</span>
                ) : mode === "alerts" ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-950">{remaining} {remaining === 1 ? "volunteer" : "volunteers"} needed</span>
                ) : <ShiftStatus state={shift.state} />}
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-3 text-sm text-slate-600">{empty}</p>}
      {link && <Link href={link.href} className="action-secondary mt-4">{link.label}</Link>}
    </section>
  );
}
