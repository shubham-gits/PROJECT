"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Decision = "approve" | "decline";

async function saveJoinRequest(programId: string, review?: { volunteerId: string; decision: Decision }) {
  try {
    const response = await fetch(`/api/programs/${programId}/join-requests`, review ? {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(review),
    } : { method: "POST" });
    if (response.ok) return;
    const result: { error?: { message?: string } } | null = await response.json().catch(() => null);
    return result?.error?.message ?? "Couldn’t update the join request. Please try again.";
  } catch {
    return "Couldn’t reach the server. Please try again.";
  }
}

export function RequestToJoinButton({ programId }: { programId: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();

  async function submit() {
    setSaving(true);
    setError(undefined);
    const failure = await saveJoinRequest(programId);
    setSaving(false);
    if (failure) {
      setError(failure);
      return;
    }
    setSent(true);
    router.refresh();
  }

  return sent ? <p role="status" className="text-sm font-medium text-amber-900">Request pending</p> : (
    <div className="space-y-2">
      <button type="button" disabled={saving} onClick={submit} className="action-primary">
        {saving ? "Sending…" : "Request to join"}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function ReviewJoinRequestActions({
  programId, volunteerId, onReviewed,
}: {
  programId: string;
  volunteerId: string;
  onReviewed: (decision: Decision) => void;
}) {
  const [saving, setSaving] = useState<Decision>();
  const [error, setError] = useState<string>();

  async function submit(decision: Decision) {
    setSaving(decision);
    setError(undefined);
    const failure = await saveJoinRequest(programId, { volunteerId, decision });
    if (failure) {
      setSaving(undefined);
      setError(failure);
      return;
    }
    onReviewed(decision);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={Boolean(saving)} onClick={() => submit("approve")} className="action-primary">
          {saving === "approve" ? "Approving…" : "Approve"}
        </button>
        <button type="button" disabled={Boolean(saving)} onClick={() => submit("decline")} className="action-secondary">
          {saving === "decline" ? "Declining…" : "Decline"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
