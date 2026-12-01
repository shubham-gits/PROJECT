"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

export function ShiftNoteForm({ shiftId }: { shiftId: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = saving || refreshing;

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const note = String(new FormData(form).get("note"));
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch(`/api/shifts/${shiftId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      if (!response.ok) {
        const result: { error?: { message: string; fields?: { note?: string[] } } } | null = await response.json().catch(() => null);
        setError(result?.error?.fields?.note?.[0] ?? result?.error?.message ?? "Couldn’t add the note. Please try again.");
        return;
      }
      form.reset();
      setNotice("Note added.");
      startTransition(() => router.refresh());
    } catch {
      setError("Couldn’t reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form method="post" onSubmit={saveNote} className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="shift-note-label">
      <label id="shift-note-label" htmlFor="shift-note" className="block font-semibold">Coordinator note</label>
      <textarea
        id="shift-note"
        name="note"
        required
        rows={4}
        maxLength={2000}
        disabled={busy}
        aria-describedby={error ? "shift-note-error" : undefined}
        className="mt-2 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-2 focus:outline-offset-1 focus:outline-emerald-800"
      />
      {error && <p role="alert" id="shift-note-error" className="mt-2 text-sm text-red-800">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="mt-3 min-h-10 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60"
      >
        {busy ? "Adding note…" : "Add note"}
      </button>
      <p role="status" className="mt-2 text-sm font-medium text-emerald-900 empty:mt-0">{notice}</p>
    </form>
  );
}
