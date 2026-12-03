"use client";

import { useRouter } from "next/navigation";
import { AlertDialog } from "radix-ui";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";

import type { ShiftState } from "@/server/shifts";
import type { WaitlistAvailability } from "@/server/waitlist";

type Person = { id: string; name: string };
type Change =
  | { kind: "signup"; volunteerId?: string; claimWaitlist?: true }
  | { kind: "cancel"; signupId: string }
  | { kind: "close" | "joinWaitlist" | "leaveWaitlist" };
type Props = {
  shiftId: string;
  state: ShiftState;
  coordinator: boolean;
  archived: boolean;
  endsAt: number;
  renderedAt: number;
  closingTime: string;
  candidates: Person[];
  signups: Person[];
  waitlist?: WaitlistAvailability;
};

const notices = {
  signup: "Signup saved.",
  cancel: "Signup cancelled.",
  close: "Shift closed.",
  joinWaitlist: "You joined the waitlist.",
  leaveWaitlist: "You left the waitlist.",
};
const shiftEndpoints = { signup: "signups", close: "close", joinWaitlist: "waitlist", leaveWaitlist: "waitlist" };

export function ShiftActions({ shiftId, state, coordinator, archived, endsAt, renderedAt, closingTime, candidates, signups, waitlist }: Props) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<{ change: Change; message: string }>();
  const [pending, setPending] = useState<Change["kind"]>();
  const [closeOpen, setCloseOpen] = useState(false);
  const [elapsedEnd, setElapsedEnd] = useState<number>();
  const [refreshing, startTransition] = useTransition();
  const signupTitle = useRef<HTMLHeadingElement>(null);
  const focusAfterChange = useRef(false);
  const busy = pending !== undefined || refreshing;
  const closed = state === "closed";
  const canClose = endsAt <= renderedAt || endsAt === elapsedEnd;
  const ownSignup = coordinator ? undefined : signups[0];
  const unavailableReason = closed ? "Signups are locked for this shift."
    : !coordinator && canClose ? "This shift has already ended."
    : archived ? "This program is archived. New signups are unavailable."
    : state === "filled" && !ownSignup ? "All spots are taken."
    : waitlist && !waitlist.publicSpace && !waitlist.offered ? "Open spots are reserved for the waitlist."
    : coordinator && candidates.length === 0 ? "No program members are available to sign up."
    : undefined;
  const canSignUp = !unavailableReason && !ownSignup && (!waitlist?.queued || waitlist.offered);
  const canJoinWaitlist = !canClose && waitlist && !waitlist.queued && !waitlist.publicSpace;
  const errorMessage = error && <p role="alert" className="feedback-error">{error.message}</p>;
  const cancellationErrorId = error?.change.kind === "cancel" ? error.change.signupId : undefined;

  useEffect(() => {
    if (closed || canClose) return;
    // Measure time from the server snapshot so a device clock offset cannot enable closure early.
    const deadline = performance.now() + endsAt - renderedAt;
    let timer: ReturnType<typeof setTimeout>;
    function check() {
      const remaining = deadline - performance.now();
      if (remaining <= 0) {
        setElapsedEnd(endsAt);
        router.refresh();
      } else timer = setTimeout(check, Math.min(remaining, 2_147_483_647));
    }
    timer = setTimeout(check, Math.min(endsAt - renderedAt, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [closed, canClose, endsAt, renderedAt, router]);

  useEffect(() => {
    if (refreshing || !focusAfterChange.current) return;
    focusAfterChange.current = false;
    signupTitle.current?.focus();
  }, [refreshing, signups]);

  async function save(change: Change) {
    if (busy) return;
    setNotice("");
    setError(undefined);
    setPending(change.kind);
    try {
      const endpoint = change.kind === "cancel"
        ? `/api/signups/${change.signupId}`
        : `/api/shifts/${shiftId}/${shiftEndpoints[change.kind]}`;
      const body = change.kind === "signup" && (change.volunteerId || change.claimWaitlist)
        ? { volunteerId: change.volunteerId, claimWaitlist: change.claimWaitlist }
        : undefined;
      const response = await fetch(endpoint, {
        method: change.kind === "cancel" || change.kind === "leaveWaitlist" ? "DELETE" : "POST",
        ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        const result: { error?: { code: string; message: string } } | null = await response.json().catch(() => null);
        setError({ change, message: result?.error?.message ?? "Couldn’t update the shift. Please try again." });
        if (response.status === 404 || response.status === 409 && result?.error?.code !== "TOO_EARLY_TO_CLOSE") {
          if (change.kind === "close") setCloseOpen(false);
          focusAfterChange.current = true;
          startTransition(() => router.refresh());
        }
        return;
      }
      if (change.kind === "close") setCloseOpen(false);
      setNotice(notices[change.kind]);
      focusAfterChange.current = true;
      startTransition(() => router.refresh());
    } catch {
      setError({ change, message: "Couldn’t reach the server. Please try again." });
    } finally {
      setPending(undefined);
    }
  }

  function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = new FormData(event.currentTarget).get("volunteerId");
    void save({
      kind: "signup",
      volunteerId: typeof chosen === "string" ? chosen : undefined,
      claimWaitlist: waitlist?.offered ? true : undefined,
    });
  }

  return (
    <div className="mt-6 space-y-5">
      <p role="status" className="feedback-success empty:sr-only">
        {notice}
      </p>
      <div className={`grid items-start gap-5 ${coordinator ? "lg:grid-cols-2" : ""}`}>
        <section aria-labelledby="shift-signup-action" className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 ref={coordinator ? undefined : signupTitle} id="shift-signup-action" tabIndex={coordinator ? undefined : -1} className="text-xl font-semibold tracking-tight">
            {coordinator ? (canClose && !closed ? "Record a past signup" : "Sign up a volunteer") : "Your signup"}
          </h2>
          {ownSignup && <p className="text-sm font-medium text-slate-800">You’re signed up.</p>}
          {unavailableReason && <p className="text-sm text-slate-600">{unavailableReason}</p>}
          {!canClose && waitlist?.offered && <p className="text-sm font-semibold text-emerald-900">A spot is available for you.</p>}
          {!canClose && waitlist?.queued && !waitlist.offered && (
            <p className="text-sm font-medium text-slate-700">You’re on the waitlist. Check your dashboard for an opening.</p>
          )}
          {canSignUp && (
            <form onSubmit={signUp} className="space-y-3">
              {coordinator && (
                <div>
                  <label htmlFor="signup-volunteer" className="block text-sm font-medium text-slate-800">Volunteer</label>
                  <select
                    id="signup-volunteer"
                    name="volunteerId"
                    defaultValue=""
                    disabled={busy}
                    required
                    className="form-control mt-1.5"
                  >
                    <option value="" disabled>Select a program member</option>
                    {candidates.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </div>
              )}
              <button type="submit" disabled={busy} className="action-primary w-full sm:w-auto">
                {pending === "signup" ? "Signing up…" : coordinator ? "Sign up volunteer" : waitlist?.offered ? "Claim spot" : "Sign up"}
              </button>
            </form>
          )}
          {canJoinWaitlist && (
            <button type="button" disabled={busy} onClick={() => void save({ kind: "joinWaitlist" })} className="action-primary">
              {pending === "joinWaitlist" ? "Joining…" : "Join waitlist"}
            </button>
          )}
          {!canClose && waitlist?.queued && (
            <button type="button" disabled={busy} onClick={() => void save({ kind: "leaveWaitlist" })} className="action-secondary">
              {pending === "leaveWaitlist" ? "Leaving…" : "Leave waitlist"}
            </button>
          )}
          {ownSignup && !closed && (
            <button type="button" disabled={busy} onClick={() => void save({ kind: "cancel", signupId: ownSignup.id })} className="action-secondary">
              {pending === "cancel" ? "Cancelling signup…" : "Cancel signup"}
            </button>
          )}
          {(error?.change.kind === "signup" || error?.change.kind === "close" && closed || !coordinator) && errorMessage}
        </section>

        {coordinator && (
          <section aria-labelledby="shift-signups" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 ref={signupTitle} id="shift-signups" tabIndex={-1} className="text-xl font-semibold tracking-tight">Active signups</h2>
            {cancellationErrorId && !signups.some(({ id }) => id === cancellationErrorId) && (
              <div className="mt-3">{errorMessage}</div>
            )}
            {signups.length ? (
              <ul className="mt-2 divide-y divide-slate-200">
                {signups.map(({ id, name }) => (
                  <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="min-w-0 text-sm font-medium wrap-break-word">{name}</span>
                    {!closed && (
                      <button
                        type="button"
                        aria-label={`Cancel signup for ${name}`}
                        disabled={busy}
                        onClick={() => void save({ kind: "cancel", signupId: id })}
                        className="action-secondary"
                      >
                        Cancel signup
                      </button>
                    )}
                    {cancellationErrorId === id && <div className="w-full">{errorMessage}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-600">No volunteers have signed up.</p>
            )}
          </section>
        )}
      </div>
      {coordinator && !closed && (
        <section aria-labelledby="shift-closure" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="shift-closure" className="text-xl font-semibold tracking-tight">Shift closure</h2>
          <p id="close-shift-time" className="text-sm text-slate-600">
            {canClose ? "Closing locks the signup roster." : `You can close this shift at ${closingTime}, after it ends.`}
          </p>
          <AlertDialog.Root open={closeOpen} onOpenChange={(open) => {
            if (busy) return;
            if (error?.change.kind === "close") setError(undefined);
            setCloseOpen(open);
          }}>
            <AlertDialog.Trigger asChild>
              <button type="button" disabled={busy || !canClose} aria-describedby="close-shift-time" className="action-secondary">Close shift</button>
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Overlay className="fixed inset-0 z-40 bg-slate-950/45" />
              <AlertDialog.Content
                className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
                onCloseAutoFocus={(event) => { if (focusAfterChange.current) event.preventDefault(); }}
                onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}
              >
                <AlertDialog.Title className="text-2xl font-semibold tracking-tight">Close shift</AlertDialog.Title>
                <AlertDialog.Description className="text-sm text-slate-600">Closing the shift locks the roster. Volunteers can no longer sign up or cancel.</AlertDialog.Description>
                {error?.change.kind === "close" && errorMessage}
                <div className="flex flex-wrap justify-end gap-2">
                  <AlertDialog.Cancel asChild>
                    <button type="button" disabled={busy} className="action-secondary">Keep shift open</button>
                  </AlertDialog.Cancel>
                  <button type="button" disabled={busy || !canClose} onClick={() => void save({ kind: "close" })} className="action-primary">
                    {pending === "close" ? "Closing shift…" : "Close shift"}
                  </button>
                </div>
              </AlertDialog.Content>
            </AlertDialog.Portal>
          </AlertDialog.Root>
          {error?.change.kind === "close" && !closeOpen && errorMessage}
        </section>
      )}
    </div>
  );
}
