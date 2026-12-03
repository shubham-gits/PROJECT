import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { NavigationPending } from "@/components/navigation-pending";
import { RefreshAt } from "@/components/refresh-at";
import { ShiftStatus } from "@/components/shift-status";
import { ShiftForm } from "@/components/shift-form";
import { accountDestination } from "@/lib/account-destination";
import { loginHref } from "@/lib/login-destination";
import { displayShiftState } from "@/lib/shift-state";
import { getCurrentUser } from "@/server/auth/current-user";
import { now, organizationTimeZone } from "@/server/clock";
import { DomainError } from "@/server/errors";
import { listMembers } from "@/server/memberships";
import { getProgram } from "@/server/programs";
import { listProgramShifts } from "@/server/shifts";

import { DeleteShiftButton } from "./delete-shift-button";
import { MemberManager } from "./member-manager";
import { RecurringScheduleForm } from "./recurring-schedule-form";

export const metadata: Metadata = { title: "Program details | Volunteer Scheduling" };

export default async function ProgramDetailsPage({
  params,
}: {
  params: Promise<{ programId: string }>;
}) {
  const { programId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(`/programs/${encodeURIComponent(programId)}`));
  const program = await getProgram(user, programId).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === "NOT_FOUND") notFound();
    throw error;
  });

  const coordinator = user.role === "coordinator";
  const [shifts, members] = await Promise.all([
    listProgramShifts(user, program.id),
    coordinator ? listMembers(user, program.id) : [],
  ]);
  const reference = now();
  const shiftGroups = [
    { title: "Current & upcoming", items: shifts.filter(shift => shift.ends_at > reference) },
    { title: "Past shifts", items: shifts.filter(shift => shift.ends_at <= reference).reverse() },
  ];
  const timeZone = organizationTimeZone();
  const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <Link
        href={accountDestination(user.role)}
        className="rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
      >
        {coordinator ? "All programs" : "My Programs"}
      </Link>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-4xl font-semibold tracking-tight wrap-break-word sm:text-5xl">{program.name}</h1>
          {program.archived_at && (
            <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium text-slate-700">Archived</span>
          )}
        </div>
        {coordinator && (
          <a href={`/api/programs/${program.id}/roster.csv`} download className="action-secondary gap-2">
            <Download aria-hidden="true" className="size-4 shrink-0" />Download roster CSV
          </a>
        )}
      </div>
      <p className="mt-3 max-w-3xl text-base leading-relaxed wrap-break-word whitespace-pre-wrap text-slate-700">
        {program.description}
      </p>
      {program.archived_at && (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p>New shifts and signups are unavailable while this program is archived.</p>
          {coordinator && <Link href="/programs?status=archived" className="control-focus mt-2 inline-block rounded-sm font-semibold text-emerald-800 underline underline-offset-4">View archived programs to restore it</Link>}
        </div>
      )}

      {coordinator && (
        <nav aria-label="Program sections" className="mt-6 flex flex-wrap gap-2">
          {!program.archived_at && <a href="#new-shift" className="action-primary">Create shift</a>}
          <a href="#shifts-title" className="action-secondary">Shifts</a>
          <a href="#schedule-title" className="action-secondary">Schedule</a>
          <a href="#members-title" className="action-secondary">Members</a>
          <Link href="/programs/requests" className="action-secondary relative">Join requests<NavigationPending /></Link>
        </nav>
      )}

      <div className={`mt-8 ${coordinator ? "grid items-start gap-8 lg:grid-cols-2" : "max-w-3xl"}`}>
        <section aria-labelledby="shifts-title" className="min-w-0">
          <RefreshAt reference={reference} deadlines={shifts.map(shift => shift.ends_at)} />
          <h2 id="shifts-title" tabIndex={-1} className="control-focus mb-4 scroll-mt-4 rounded-sm text-2xl font-semibold tracking-tight">
            Shifts
          </h2>
          {shifts.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-slate-600">No shifts scheduled yet.</p>
          ) : shiftGroups.filter(({ items }) => items.length > 0).map(({ title, items }) => (
            <div key={title} className="mb-5 last:mb-0">
              <h3 className="mb-2 text-base font-semibold text-slate-700">{title}</h3>
              <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
                {items.map((shift) => {
                  const schedule = `${dateTime.formatRange(shift.starts_at, shift.ends_at)} (${timeZone})`;
                  const editable = shift.state !== "closed";
                  const deletable = editable || shift.signup_count === "0";
                  return (
                    <li key={shift.id} className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="min-w-0 font-semibold wrap-break-word">
                          <Link
                            href={`/shifts/${shift.id}`}
                            className="rounded-sm text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                          >
                            {shift.location}
                          </Link>
                        </h4>
                        <ShiftStatus state={displayShiftState(shift, reference)} />
                      </div>
                      <p className="mt-1 text-sm text-slate-700">{schedule}</p>
                      <p className="mt-1 text-sm text-slate-600">{shift.signup_count} / {shift.required_headcount} volunteers</p>
                      {coordinator && deletable && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {editable && (
                            <ShiftForm timeZone={timeZone} shift={{
                              id: shift.id,
                              date: shift.start_date,
                              startTime: shift.start_time,
                              durationMinutes: shift.duration_minutes,
                              location: shift.location,
                              requiredHeadcount: shift.required_headcount,
                            }} />
                          )}
                          <DeleteShiftButton id={shift.id} location={shift.location} schedule={schedule} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        {coordinator && (
          <section aria-labelledby="schedule-title" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 id="schedule-title" tabIndex={-1} className="control-focus scroll-mt-4 rounded-sm text-2xl font-semibold tracking-tight">
                Schedule
              </h2>
              {!program.archived_at && (
                <a href="#recurring-schedule-title" className="action-secondary">Recurring schedule</a>
              )}
            </div>
            {program.archived_at ? (
              <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Restore the program to schedule new shifts.</p>
            ) : (
              <div className="space-y-5">
                <ShiftForm programId={program.id} timeZone={timeZone} />
                <RecurringScheduleForm programId={program.id} timeZone={timeZone} />
              </div>
            )}
          </section>
        )}
      </div>

      {coordinator && (
        <MemberManager
          programId={program.id}
          members={members.map(({ user_id, name, email }) => ({ user_id, name, email }))}
        />
      )}
    </main>
  );
}
