"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";

type Problem = { message: string; fields?: Record<string, string[]> };
type ScheduleReport = {
  created: { id: string; date: string }[];
  skipped: { date: string; reason: "holiday" | "already_exists" }[];
};

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const skipLabels = { holiday: "Holiday", already_exists: "Already scheduled" };
const fields = [
  { name: "from", label: "From date", type: "date" },
  { name: "to", label: "Through date", type: "date" },
  { name: "weekday", label: "Weekday" },
  { name: "startTime", label: "Start time", type: "time" },
  { name: "durationMinutes", label: "Duration (minutes)", type: "number", min: 1, max: 2147483647 },
  { name: "requiredHeadcount", label: "Volunteers needed", type: "number", min: 1, max: 2147483647 },
  { name: "location", label: "Location", type: "text", maxLength: 200 },
  { name: "holidays", label: "Holiday dates (optional)" },
] as const;

export function RecurringScheduleForm({ programId, timeZone }: { programId: string; timeZone: string }) {
  const router = useRouter();
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [report, setReport] = useState<ScheduleReport>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const data = new FormData(event.currentTarget);
    setBusy(true);
    setProblem(undefined);
    setReport(undefined);
    try {
      const response = await fetch(`/api/programs/${programId}/schedule/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: String(data.get("from")),
          to: String(data.get("to")),
          weekday: Number(data.get("weekday")),
          startTime: String(data.get("startTime")),
          durationMinutes: Number(data.get("durationMinutes")),
          requiredHeadcount: Number(data.get("requiredHeadcount")),
          location: String(data.get("location")),
          holidays: String(data.get("holidays")).split(/[\s,]+/).filter(Boolean),
        }),
      });
      if (!response.ok) {
        const result: { error?: Problem } | null = await response.json().catch(() => null);
        setProblem(result?.error ?? { message: "Couldn’t generate the schedule. Please try again." });
        return;
      }

      const result: ScheduleReport = await response.json();
      setReport(result);
      if (result.created.length > 0) router.refresh();
    } catch {
      setProblem({ message: "Couldn’t reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="recurring-schedule-title" className="rounded-2xl border border-slate-200 p-5 sm:p-6">
      <h3 id="recurring-schedule-title" tabIndex={-1} className="control-focus scroll-mt-4 rounded-sm text-xl font-semibold tracking-tight">
        Recurring schedule
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        Create weekly shifts in {timeZone}. The date range includes both dates and can span up to 366 days.
      </p>
      <form method="post" onSubmit={submit} className="mt-4 space-y-4">
        <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
          {fields.map(({ name, label, ...input }) => {
            const id = `${formId}-${name}`;
            const error = problem?.fields?.[name]?.[0];
            const wide = name === "location" || name === "holidays";
            const control = {
              id, name,
              "aria-invalid": Boolean(error),
              "aria-describedby": [name === "holidays" ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined,
              className: "mt-1.5 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600",
            };
            return (
              <div key={name} className={wide ? "sm:col-span-2" : undefined}>
                <label htmlFor={id} className="block text-sm font-medium text-slate-800">{label}</label>
                {name === "weekday" ? (
                  <select {...control} defaultValue="" required>
                    <option value="" disabled>Select a weekday</option>
                    {weekdays.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}
                  </select>
                ) : name === "holidays" ? (
                  <>
                    <p id={`${id}-hint`} className="mt-1 text-sm text-slate-600">
                      Use YYYY-MM-DD, separated by commas or new lines.
                    </p>
                    <textarea {...control} rows={2} />
                  </>
                ) : (
                  <input {...control} {...input} required />
                )}
                {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{error}</p>}
              </div>
            );
          })}
        </fieldset>
        {problem && <p role="alert" className="text-sm font-medium text-red-700">{problem.message}</p>}
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60"
        >
          {busy ? "Generating…" : "Generate schedule"}
        </button>
      </form>
      <p role="status" className="mt-4 text-sm font-medium text-slate-800 empty:mt-0">
        {report && (report.created.length === 0 && report.skipped.length === 0
          ? "No dates matched the selected weekday."
          : `${report.created.length} created · ${report.skipped.length} skipped`)}
      </p>
      {report && (
        <div className="mt-3 grid gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
          <div>
            <h4 className="font-semibold text-slate-900">Created dates</h4>
            {report.created.length === 0 ? <p className="mt-1 text-slate-600">None</p> : (
              <ul className="mt-1 space-y-1">
                {report.created.map(({ id, date }) => (
                  <li key={id}>
                    <Link href={`/shifts/${id}`} className="rounded-sm text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                      <time dateTime={date}>{date}</time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="font-semibold text-slate-900">Skipped dates</h4>
            {report.skipped.length === 0 ? <p className="mt-1 text-slate-600">None</p> : (
              <ul className="mt-1 space-y-1 text-slate-700">
                {report.skipped.map(({ date, reason }) => (
                  <li key={date}><time dateTime={date}>{date}</time> · {skipLabels[reason]}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
