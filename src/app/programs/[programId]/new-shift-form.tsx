"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

type Problem = { message: string; fields?: Record<string, string[]> };

const fields = [
  { name: "date", label: "Date", type: "date" },
  { name: "startTime", label: "Start time", type: "time" },
  { name: "durationMinutes", label: "Duration (minutes)", type: "number", min: 1, max: 2147483647 },
  { name: "requiredHeadcount", label: "Volunteers needed", type: "number", min: 1, max: 2147483647 },
  { name: "location", label: "Location", type: "text", maxLength: 200 },
] as const;

export function NewShiftForm({ programId, timeZone }: { programId: string; timeZone: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const input = new FormData(form);
    setBusy(true);
    setProblem(undefined);
    setNotice("");
    try {
      const response = await fetch(`/api/programs/${programId}/shifts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: input.get("date"),
          startTime: input.get("startTime"),
          durationMinutes: Number(input.get("durationMinutes")),
          requiredHeadcount: Number(input.get("requiredHeadcount")),
          location: input.get("location"),
        }),
      });
      if (!response.ok) {
        const result: { error?: Problem } | null = await response.json().catch(() => null);
        setProblem(result?.error ?? { message: "Couldn’t create the shift. Please try again." });
        return;
      }
      form.reset();
      setNotice("Shift created.");
      router.refresh();
    } catch {
      setProblem({ message: "Couldn’t reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="new-shift-title" className="rounded-2xl border border-slate-200 p-5 sm:p-6">
      <h3 id="new-shift-title" className="text-xl font-semibold tracking-tight">New shift</h3>
      <p className="mt-1 text-sm text-slate-600">Times are shown in {timeZone}.</p>
      <form method="post" onSubmit={submit} className="mt-4 space-y-4">
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
          {fields.map(({ name, label, ...input }) => {
            const error = problem?.fields?.[name]?.[0];
            return (
              <div key={name} className={name === "location" ? "sm:col-span-2" : undefined}>
                <label htmlFor={`shift-${name}`} className="block text-sm font-medium text-slate-800">{label}</label>
                <input
                  id={`shift-${name}`}
                  name={name}
                  {...input}
                  required
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `shift-${name}-error` : undefined}
                  className="mt-1.5 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600"
                />
                {error && <p id={`shift-${name}-error`} className="mt-1 text-sm text-red-700">{error}</p>}
              </div>
            );
          })}
        </fieldset>
        {problem && <p role="alert" className="text-sm font-medium text-red-700">{problem.message}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60"
          >
            {busy ? "Creating…" : "Create shift"}
          </button>
          <p role="status" className="text-sm font-medium text-emerald-800">{notice}</p>
        </div>
      </form>
    </section>
  );
}
