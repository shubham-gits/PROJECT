import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { accountDestination } from "@/lib/account-destination";
import { shiftLabels } from "@/lib/shift-state";
import { getCurrentUser } from "@/server/auth/current-user";
import { organizationTimeZone } from "@/server/clock";
import { DomainError } from "@/server/errors";
import { listMembers } from "@/server/memberships";
import { getProgram } from "@/server/programs";
import { listProgramShifts } from "@/server/shifts";

import { DeleteShiftButton } from "./delete-shift-button";
import { MemberManager } from "./member-manager";
import { RecurringScheduleForm } from "./recurring-schedule-form";
import { ShiftForm } from "./shift-form";

export const metadata: Metadata = { title: "Program details | Volunteer Scheduling" };

export default async function ProgramDetailsPage({
  params,
}: {
  params: Promise<{ programId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { programId } = await params;
  const program = await getProgram(user, programId).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === "NOT_FOUND") notFound();
    throw error;
  });

  const coordinator = user.role === "coordinator";
  const [shifts, members] = await Promise.all([
    listProgramShifts(user, program.id),
    coordinator ? listMembers(user, program.id) : [],
  ]);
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
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <h1 className="text-4xl font-semibold tracking-tight wrap-break-word sm:text-5xl">{program.name}</h1>
        {program.archived_at && (
          <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium text-slate-700">Archived</span>
        )}
      </div>
      <p className="mt-3 max-w-3xl text-base leading-relaxed wrap-break-word whitespace-pre-wrap text-slate-700">
        {program.description}
      </p>

      <section aria-labelledby="shifts-title" className="mt-10">
        <h2 id="shifts-title" tabIndex={-1} className="text-2xl font-semibold tracking-tight">Shifts</h2>
        <div className={`mt-4 grid items-start gap-5 ${coordinator ? "lg:grid-cols-2" : "max-w-3xl"}`}>
          {shifts.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-slate-600">No shifts scheduled yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200">
              {shifts.map((shift) => {
                const schedule = `${dateTime.formatRange(shift.starts_at, shift.ends_at)} (${timeZone})`;
                const editable = shift.state !== "closed";
                const deletable = editable || shift.signup_count === "0";
                return (
                  <li key={shift.id} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="min-w-0 font-semibold wrap-break-word">
                        <Link
                          href={`/shifts/${shift.id}`}
                          className="rounded-sm text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                        >
                          {shift.location}
                        </Link>
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                        {shiftLabels[shift.state]}
                      </span>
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
          )}
          {coordinator && (
            <div className="min-w-0 space-y-5">
              <ShiftForm programId={program.id} timeZone={timeZone} />
              {!program.archived_at && <RecurringScheduleForm programId={program.id} timeZone={timeZone} />}
            </div>
          )}
        </div>
      </section>

      {coordinator && (
        <MemberManager
          programId={program.id}
          members={members.map(({ user_id, name, email }) => ({ user_id, name, email }))}
        />
      )}
    </main>
  );
}
