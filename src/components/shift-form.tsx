"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { type FormEvent, useId, useState } from "react";

type Problem = { message: string; fields?: Record<string, string[]> };

const fields = [
  { name: "date", label: "Date", type: "date" },
  { name: "startTime", label: "Start time", type: "time" },
  { name: "durationMinutes", label: "Duration (minutes)", type: "number", min: 1, max: 2147483647 },
  { name: "requiredHeadcount", label: "Volunteers needed", type: "number", min: 1, max: 2147483647 },
  { name: "location", label: "Location", type: "text", maxLength: 200 },
] as const;

type ShiftFields = {
  date: string;
  startTime: string;
  durationMinutes: number;
  requiredHeadcount: number;
  location: string;
};

type ShiftFormProps = { timeZone: string } & (
  { programId: string; shift?: never; programs?: never }
  | { shift: ShiftFields & { id: string }; programId?: never; programs?: never }
  | { programs: { id: string; name: string }[]; shift?: never; programId?: never }
);

export function ShiftForm({ programId, programs, shift, timeZone }: ShiftFormProps) {
  const router = useRouter();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [notice, setNotice] = useState("");
  const [createdId, setCreatedId] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const selectedProgram = programId ?? String(formData.get("programId") ?? "");
    if (!shift && !selectedProgram) return;
    const input = {
      date: String(formData.get("date")),
      startTime: String(formData.get("startTime")),
      durationMinutes: Number(formData.get("durationMinutes")),
      requiredHeadcount: Number(formData.get("requiredHeadcount")),
      location: String(formData.get("location")),
    };
    const payload = shift
      ? Object.fromEntries(fields.filter(({ name }) => input[name] !== shift[name]).map(({ name }) => [name, input[name]]))
      : input;
    if (Object.keys(payload).length === 0) {
      setOpen(false);
      return;
    }

    setBusy(true);
    setProblem(undefined);
    setNotice("");
    setCreatedId(undefined);
    try {
      const endpoint = shift ? `/api/shifts/${shift.id}` : `/api/programs/${selectedProgram}/shifts`;
      const response = await fetch(endpoint, {
        method: shift ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result: { error?: Problem } | null = await response.json().catch(() => null);
        setProblem(result?.error ?? { message: "Couldn’t save the shift. Please try again." });
        return;
      }
      if (shift) setOpen(false);
      else {
        const { shift: created }: { shift: { id: string } } = await response.json();
        setCreatedId(created.id);
        form.reset();
      }
      setNotice(shift ? "Shift updated." : "Shift created.");
      router.refresh();
    } catch {
      setProblem({ message: "Couldn’t reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <form method="post" onSubmit={submit} className="mt-4 space-y-4">
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        {programs && (
          <label className="block text-sm font-medium text-slate-800 sm:col-span-2">
            Program
            <select name="programId" required defaultValue={programs.length === 1 ? programs[0].id : ""} className="form-control mt-1.5">
              <option value="" disabled>Choose an active program</option>
              {programs.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        {fields.map(({ name, label, ...input }) => {
          const error = problem?.fields?.[name]?.[0];
          return (
            <div key={name} className={name === "location" ? "sm:col-span-2" : undefined}>
              <label htmlFor={`${formId}-${name}`} className="block text-sm font-medium text-slate-800">{label}</label>
              <input
                id={`${formId}-${name}`}
                name={name}
                {...input}
                defaultValue={shift?.[name]}
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${formId}-${name}-error` : undefined}
                className="mt-1.5 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600"
              />
              {error && <p id={`${formId}-${name}-error`} className="mt-1 text-sm text-red-700">{error}</p>}
            </div>
          );
        })}
      </fieldset>
      {problem && <p role="alert" className="text-sm font-medium text-red-700">{problem.message}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {shift && (
          <Dialog.Close asChild>
            <button type="button" disabled={busy} className={secondaryButton}>Cancel</button>
          </Dialog.Close>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60"
        >
          {busy ? "Saving…" : shift ? "Save changes" : "Create shift"}
        </button>
        {!shift && (
          <p role="status" className="text-sm font-medium text-emerald-800">
            {notice}
            {createdId && <Link href={`/shifts/${createdId}`} className="control-focus ml-2 rounded-sm underline underline-offset-4">View shift</Link>}
          </p>
        )}
      </div>
    </form>
  );

  if (shift) {
    return (
      <Dialog.Root open={open} onOpenChange={(nextOpen) => {
        if (busy) return;
        setProblem(undefined);
        setNotice("");
        setOpen(nextOpen);
      }}>
        <div className="flex flex-wrap items-center gap-3">
          <Dialog.Trigger asChild>
            <button type="button" aria-label={`Edit shift at ${shift.location}`} className={secondaryButton}>Edit shift</button>
          </Dialog.Trigger>
          <p role="status" className="text-sm font-medium text-emerald-800">{notice}</p>
        </div>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/45" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-xl sm:p-8">
            <Dialog.Title className="text-2xl font-semibold tracking-tight">Edit shift</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-slate-600">Enter the start time in {timeZone}.</Dialog.Description>
            {form}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <section id="new-shift" aria-labelledby={programs ? "create-shift-title" : `${formId}-title`} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      {!programs && <h3 id={`${formId}-title`} className="text-xl font-semibold tracking-tight">New shift</h3>}
      <p className="mt-1 text-sm text-slate-600">Enter the start time in {timeZone}.</p>
      {form}
    </section>
  );
}

const secondaryButton = "min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60";
