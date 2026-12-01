"use client";

import { useRouter } from "next/navigation";
import { AlertDialog } from "radix-ui";
import { useRef, useState } from "react";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const secondary = `${focus} min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60`;

export function DeleteShiftButton({ id, location, schedule }: { id: string; location: string; schedule: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const deleted = useRef(false);

  async function deleteShift() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/shifts/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const result: { error?: { message: string } } | null = await response.json().catch(() => null);
        setError(result?.error?.message ?? "Couldn’t delete the shift. Please try again.");
        return;
      }
      deleted.current = true;
      setOpen(false);
      router.refresh();
    } catch {
      setError("Couldn’t reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={(nextOpen) => {
      if (busy) return;
      deleted.current = false;
      setError(undefined);
      setOpen(nextOpen);
    }}>
      <AlertDialog.Trigger asChild>
        <button type="button" aria-label={`Delete shift at ${location}`} className={secondary}>Delete shift</button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-slate-950/45" />
        <AlertDialog.Content
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-xl sm:p-8"
          onCloseAutoFocus={(event) => {
            if (!deleted.current) return;
            event.preventDefault();
            document.getElementById("shifts-title")?.focus();
          }}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <AlertDialog.Title className="text-2xl font-semibold tracking-tight">Delete shift</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-base leading-relaxed wrap-break-word text-slate-600">
            Delete the shift at {location} on {schedule}? Active signups will be cancelled and their history will be kept.
          </AlertDialog.Description>
          {error && <p role="alert" className="mt-4 text-sm font-medium text-red-700">{error}</p>}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <button type="button" disabled={busy} className={secondary}>Keep shift</button>
            </AlertDialog.Cancel>
            <button
              type="button"
              disabled={busy}
              onClick={deleteShift}
              className={`${focus} min-h-10 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60`}
            >
              {busy ? "Deleting…" : "Delete shift"}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
