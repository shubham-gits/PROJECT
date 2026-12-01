"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";

import type { ShiftState } from "@/server/shifts";

type Person = { id: string; name: string };
type Change = { kind: "signup"; volunteerId?: string } | { kind: "cancel"; signupId: string } | { kind: "close" };
type Props = {
  shiftId: string;
  state: ShiftState;
  coordinator: boolean;
  archived: boolean;
  candidates: Person[];
  signups: Person[];
};

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const primary = `${focus} min-h-10 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60`;
const secondary = `${focus} min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60`;
const notices = { signup: "Signup saved.", cancel: "Signup cancelled.", close: "Shift closed." };

export function ShiftActions({ shiftId, state, coordinator, archived, candidates, signups }: Props) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<Change["kind"]>();
  const [refreshing, startTransition] = useTransition();
  const rosterTitle = useRef<HTMLHeadingElement>(null);
  const focusAfterChange = useRef(false);
  const busy = pending !== undefined || refreshing;
  const closed = state === "closed";
  const canSignUp = !closed && !archived && state !== "filled" && (coordinator ? candidates.length > 0 : signups.length === 0);
  const showActions = canSignUp || coordinator || closed || archived || state === "filled";

  useEffect(() => {
    if (refreshing || !focusAfterChange.current) return;
    focusAfterChange.current = false;
    rosterTitle.current?.focus();
  }, [refreshing, signups]);

  async function save(change: Change) {
    if (busy) return;
    setNotice("");
    setError(undefined);
    setPending(change.kind);
    try {
      const endpoint = change.kind === "cancel"
        ? `/api/signups/${change.signupId}`
        : `/api/shifts/${shiftId}/${change.kind === "signup" ? "signups" : "close"}`;
      const body = change.kind === "signup" && change.volunteerId
        ? { volunteerId: change.volunteerId }
        : undefined;
      const response = await fetch(endpoint, {
        method: change.kind === "cancel" ? "DELETE" : "POST",
        ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        const result: { error?: { message: string } } | null = await response.json().catch(() => null);
        setError(result?.error?.message ?? "Couldn’t update the shift. Please try again.");
        return;
      }
      setNotice(notices[change.kind]);
      focusAfterChange.current = true;
      startTransition(() => router.refresh());
    } catch {
      setError("Couldn’t reach the server. Please try again.");
    } finally {
      setPending(undefined);
    }
  }

  function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = new FormData(event.currentTarget).get("volunteerId");
    void save({ kind: "signup", volunteerId: typeof chosen === "string" ? chosen : undefined });
  }

  return (
    <div className="mt-6 space-y-5">
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>}
      <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 empty:sr-only">
        {notice}
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="shift-signups" className="rounded-2xl border border-slate-200 p-5 sm:p-6">
          <h2 ref={rosterTitle} id="shift-signups" tabIndex={-1} className="text-xl font-semibold tracking-tight">
            {coordinator ? "Active signups" : "Your signup"}
          </h2>
          {signups.length ? (
            <ul className="mt-3 divide-y divide-slate-200">
              {signups.map(({ id, name }) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0 text-sm font-medium wrap-break-word">{coordinator ? name : "You’re signed up."}</span>
                  {!closed && (
                    <button
                      type="button"
                      aria-label={coordinator ? `Cancel signup for ${name}` : "Cancel signup"}
                      disabled={busy}
                      onClick={() => void save({ kind: "cancel", signupId: id })}
                      className={secondary}
                    >
                      Cancel signup
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-600">{coordinator ? "No volunteers have signed up." : "You don’t have an active signup."}</p>
          )}
        </section>

        <section aria-label="Shift actions" hidden={!showActions} className="space-y-4 rounded-2xl border border-slate-200 p-5 sm:p-6">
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
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
                  >
                    <option value="" disabled>Select a program member</option>
                    {candidates.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </div>
              )}
              <button type="submit" disabled={busy} className={primary}>{coordinator ? "Sign up volunteer" : "Sign up"}</button>
            </form>
          )}
          {closed && <p className="text-sm text-slate-600">Signups are locked for this shift.</p>}
          {!closed && archived && <p className="text-sm text-slate-600">This program is archived. New signups are unavailable.</p>}
          {!closed && !archived && state === "filled" && <p className="text-sm text-slate-600">All spots are taken.</p>}
          {!closed && !archived && state !== "filled" && coordinator && candidates.length === 0 && (
            <p className="text-sm text-slate-600">No program members are available to sign up.</p>
          )}
          {!closed && coordinator && (
            <div className="space-y-2 border-t border-slate-200 pt-4 first:border-0 first:pt-0">
              <p className="text-sm text-slate-600">Closing locks the signup roster. You can close this shift after it ends.</p>
              <button type="button" disabled={busy} onClick={() => void save({ kind: "close" })} className={secondary}>
                Close shift
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
