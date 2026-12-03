"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function MarkActivityRead({ through }: { through: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  async function markRead() {
    setSaving(true);
    setError(undefined);
    try {
      const response = await fetch("/api/alerts/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ through }),
      });
      if (!response.ok) {
        setError("Couldn’t mark activity as read. Please try again.");
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError("Couldn’t reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <button type="button" className="action-secondary" disabled={saving || refreshing} onClick={markRead}>
        {saving || refreshing ? "Marking as read…" : "Mark activity as read"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
