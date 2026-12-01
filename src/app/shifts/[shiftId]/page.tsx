import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { shiftLabels } from "@/lib/shift-state";
import { getCurrentUser } from "@/server/auth/current-user";
import { organizationTimeZone } from "@/server/clock";
import { DomainError } from "@/server/errors";
import { listMembers } from "@/server/memberships";
import { getShiftDetails } from "@/server/shifts";

import { ShiftActions } from "./shift-actions";
import { ShiftNoteForm } from "./shift-note-form";
import { ShiftTimeline } from "./shift-timeline";

export const metadata: Metadata = { title: "Shift details | Volunteer Scheduling" };

export default async function ShiftDetailsPage({ params }: { params: Promise<{ shiftId: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { shiftId } = await params;
  const { shift, signups, events } = await getShiftDetails(user, shiftId).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const coordinator = user.role === "coordinator";
  const archived = Boolean(shift.archived_at);
  const acceptingSignups = !archived && (shift.state === "open" || shift.state === "partial");
  const members = coordinator && acceptingSignups ? await listMembers(user, shift.program_id) : [];
  const signedUpIds = new Set(signups.map(({ volunteer_id }) => volunteer_id));
  const candidates = members
    .filter(({ user_id }) => !signedUpIds.has(user_id))
    .map(({ user_id, name, email }) => ({ id: user_id, name: `${name} (${email})` }));
  const signupRows = signups.map(({ id, name, email }) => ({ id, name: email ? `${name} (${email})` : name }));
  const timeZone = organizationTimeZone();
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
      <Link
        href={`/programs/${shift.program_id}`}
        className="rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
      >
        Back to {shift.program_name}
      </Link>
      <header className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 text-3xl font-semibold tracking-tight wrap-break-word sm:text-4xl">{shift.location}</h1>
          <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-slate-800 ring-1 ring-slate-200">
            {shiftLabels[shift.state]}
          </span>
        </div>
        <p className="mt-3 text-slate-700">{time.formatRange(shift.starts_at, shift.ends_at)} ({timeZone})</p>
        <p className="mt-1 text-sm text-slate-600">{shift.signup_count} / {shift.required_headcount} volunteers</p>
      </header>
      <ShiftActions
        shiftId={shift.id}
        state={shift.state}
        coordinator={coordinator}
        archived={archived}
        candidates={candidates}
        signups={signupRows}
      />
      <ShiftTimeline events={events} timeZone={timeZone}>
        {coordinator && <ShiftNoteForm shiftId={shift.id} />}
      </ShiftTimeline>
    </main>
  );
}
