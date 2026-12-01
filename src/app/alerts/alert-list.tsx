"use client";

import { Bell, CalendarDays } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { shiftLabels } from "@/lib/shift-state";

type AlertItem = {
  id: string;
  location: string;
  program: string;
  schedule: string;
  requiredHeadcount: number;
  signupCount: number;
  state: "open" | "partial";
};

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

export function AlertList({ items, coordinator }: { items: AlertItem[]; coordinator: boolean }) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const [pending, setPending] = useState<string>();
  const [refreshing, startTransition] = useTransition();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string>();
  const busy = pending !== undefined || refreshing;

  async function dismiss(id: string) {
    if (busy) return;
    setPending(id);
    setNotice("");
    setError(undefined);
    try {
      const response = await fetch(`/api/alerts/${id}/dismiss`, { method: "POST" });
      if (!response.ok) {
        const result: { error?: { message: string } } | null = await response.json().catch(() => null);
        setError(result?.error?.message ?? "Couldn’t dismiss the alert. Please try again.");
        return;
      }
      setNotice("Alert dismissed.");
      heading.current?.focus();
      startTransition(() => router.refresh());
    } catch {
      setError("Couldn’t reach the server. Please try again.");
    } finally {
      setPending(undefined);
    }
  }

  return (
    <section aria-labelledby="alert-list-title" className="mt-8 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} id="alert-list-title" tabIndex={-1} className="text-xl font-semibold tracking-tight">
          Understaffed shifts
        </h2>
        <p className="text-sm text-slate-600">{items.length} {items.length === 1 ? "alert" : "alerts"}</p>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900 empty:sr-only">{notice}</p>
      {items.length === 0 ? (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-800">
            <Bell aria-hidden="true" className="size-5" />
          </span>
          <p className="font-medium">No understaffed shifts in this window.</p>
        </div>
      ) : (
        <ul role="list" className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {items.map(({ id, location, program, schedule, requiredHeadcount, signupCount, state }) => (
            <li key={id} className="grid items-start gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                  <h3 className="min-w-0 text-lg font-semibold wrap-break-word">
                    <Link href={`/shifts/${id}`} className={`${focus} rounded-sm text-emerald-800 underline decoration-emerald-800/40 underline-offset-4 hover:decoration-emerald-800`}>
                      {location}
                    </Link>
                  </h3>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                    {shiftLabels[state]}
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium wrap-break-word text-slate-700">{program}</p>
                <p className="mt-2 flex items-start gap-2 text-sm text-slate-600">
                  <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {schedule}
                </p>
                <p className="mt-2 text-sm text-slate-700">
                  {signupCount} of {requiredHeadcount} {requiredHeadcount === 1 ? "volunteer" : "volunteers"} signed up
                </p>
              </div>
              {coordinator && (
                <button
                  type="button"
                  aria-label={`Dismiss alert for ${location}, ${schedule}`}
                  disabled={busy}
                  onClick={() => void dismiss(id)}
                  className={`${focus} min-h-10 justify-self-start rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60`}
                >
                  {pending === id ? "Dismissing…" : "Dismiss"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
