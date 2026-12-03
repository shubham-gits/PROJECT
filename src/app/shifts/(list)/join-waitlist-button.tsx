"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function JoinWaitlistButton({ shiftId, location }: { shiftId: string; location: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string>();

  async function join() {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/shifts/${shiftId}/waitlist`, { method: "POST" });
      if (response.ok) {
        setJoined(true);
        router.refresh();
        return;
      }
      const result: { error?: { message?: string } } | null = await response.json().catch(() => null);
      setError(result?.error?.message ?? "Couldn’t join the waitlist. Please try again.");
    } catch {
      setError("Couldn’t reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return joined ? <p role="status" className="text-sm font-medium text-emerald-900">On waitlist</p> : (
    <div className="space-y-2">
      <button type="button" disabled={busy} onClick={join} aria-label={`Join waitlist for ${location}`} className="action-secondary">
        {busy ? "Joining…" : "Join waitlist"}
      </button>
      {error && <p role="alert" className="text-sm text-red-700 sm:max-w-48">{error}</p>}
    </div>
  );
}
