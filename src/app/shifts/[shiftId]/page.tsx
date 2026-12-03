import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { RefreshAt } from "@/components/refresh-at";
import { ShiftCalendarLink } from "@/components/shift-calendar-link";
import { ShiftStatus } from "@/components/shift-status";
import { loginHref, pagePath, safeLoginDestination } from "@/lib/login-destination";
import { displayShiftState } from "@/lib/shift-state";
import { getCurrentUser } from "@/server/auth/current-user";
import { now, organizationTimeZone } from "@/server/clock";
import { getDb } from "@/server/db";
import { DomainError } from "@/server/errors";
import { listMembers } from "@/server/memberships";
import { getShiftDetails } from "@/server/shifts";
import { readWaitlistAvailability } from "@/server/waitlist";

import { ShiftActions } from "./shift-actions";
import { ShiftNoteForm } from "./shift-note-form";
import { ShiftTimeline } from "./shift-timeline";

export const metadata: Metadata = { title: "Shift details | Volunteer Scheduling" };

export default async function ShiftDetailsPage({ params, searchParams }: {
  params: Promise<{ shiftId: string }>;
  searchParams: Promise<{ fromSearch?: string | string[] }>;
}) {
  const { shiftId } = await params;
  const { fromSearch } = await searchParams;
  const source = safeLoginDestination(fromSearch);
  const searchReturn = source === "/shifts" || source?.startsWith("/shifts?") ? source : undefined;
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(pagePath(`/shifts/${encodeURIComponent(shiftId)}`, { fromSearch: searchReturn })));
  const { shift, signups, events } = await getShiftDetails(user, shiftId).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const coordinator = user.role === "coordinator";
  const archived = Boolean(shift.archived_at);
  const reference = now();
  const upcoming = shift.starts_at > reference;
  const acceptingSignups = !archived && (shift.state === "open" || shift.state === "partial");
  const [members, waitlist] = await Promise.all([
    coordinator && acceptingSignups ? listMembers(user, shift.program_id) : [],
    !coordinator && upcoming && !archived && shift.state !== "closed" && signups.length === 0
      ? readWaitlistAvailability(getDb(), shift.id, user.id, shift.required_headcount - Number(shift.signup_count))
      : undefined,
  ]);
  const signedUpIds = new Set(signups.map(({ volunteer_id }) => volunteer_id));
  const candidates = members
    .filter(({ user_id }) => !signedUpIds.has(user_id))
    .map(({ user_id, name, email }) => ({ id: user_id, name: `${name} (${email})` }));
  const signupRows = signups.map(({ id, name, email }) => ({ id, name: email ? `${name} (${email})` : name }));
  const timeZone = organizationTimeZone();
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  return (
    <main className="mx-auto max-w-5xl px-5 py-6 sm:px-8 sm:py-10">
      {waitlist && <RefreshAt reference={reference} deadlines={[shift.starts_at]} />}
      <nav aria-label="Back links" className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-emerald-800">
        {searchReturn && <Link href={searchReturn} className="control-focus rounded-sm underline underline-offset-4">Back to search results</Link>}
        <Link href={`/programs/${shift.program_id}`} className="control-focus min-w-0 rounded-sm wrap-break-word underline underline-offset-4">
          Back to {shift.program_name}
        </Link>
      </nav>
      <header className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 text-3xl font-semibold tracking-tight wrap-break-word sm:text-4xl">{shift.location}</h1>
          <ShiftStatus state={displayShiftState(shift, reference)} />
        </div>
        <p className="mt-3 text-slate-700">{time.formatRange(shift.starts_at, shift.ends_at)} ({timeZone})</p>
        <p className="mt-1 text-sm text-slate-600">{shift.signup_count} / {shift.required_headcount} volunteers</p>
        {!coordinator && signups.length > 0 && upcoming && !archived && shift.state !== "closed" && (
          <div className="mt-3"><ShiftCalendarLink shiftId={shift.id} /></div>
        )}
      </header>
      <ShiftActions
        shiftId={shift.id}
        state={shift.state}
        coordinator={coordinator}
        archived={archived}
        endsAt={shift.ends_at.getTime()}
        renderedAt={reference.getTime()}
        closingTime={`${time.format(shift.ends_at)} (${timeZone})`}
        candidates={candidates}
        signups={signupRows}
        waitlist={waitlist}
      />
      <ShiftTimeline events={events} timeZone={timeZone}>
        {coordinator && <ShiftNoteForm shiftId={shift.id} />}
      </ShiftTimeline>
    </main>
  );
}
