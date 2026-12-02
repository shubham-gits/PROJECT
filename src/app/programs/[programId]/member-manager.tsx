"use client";

import { UserMinus, UserRound, UserRoundPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { type FormEvent, useEffect, useRef, useState } from "react";

type Member = { user_id: string; name: string; email: string };
type MemberChange = { method: "POST"; payload: { email: string } }
  | { method: "DELETE"; payload: { userId: string } };

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const primary = `${focus} inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60`;
const secondary = `${focus} inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60`;

async function saveMembership(programId: string, change: MemberChange): Promise<string | undefined> {
  try {
    const response = await fetch(`/api/programs/${programId}/members`, {
      method: change.method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change.payload),
    });
    if (response.ok) return;
    const result: { error?: { message: string; fields?: { email?: string[] } } } | null =
      await response.json().catch(() => null);
    return result?.error?.fields?.email?.[0] ?? result?.error?.message ?? "Couldn’t update the membership.";
  } catch {
    return "Couldn’t reach the server. Please try again.";
  }
}

export function MemberManager({ programId, members }: { programId: string; members: Member[] }) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string>();
  const [adding, setAdding] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const focusAfterRemoval = useRef(false);

  useEffect(() => {
    if (!focusAfterRemoval.current) return;
    focusAfterRemoval.current = false;
    emailInput.current?.focus();
  }, [members]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding) return;
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email") ?? "");
    setAdding(true);
    setNotice("");
    setError(undefined);

    const failure = await saveMembership(programId, { method: "POST", payload: { email } });
    setAdding(false);
    if (failure) {
      setError(failure);
      return;
    }
    form.reset();
    setNotice("Volunteer added.");
    router.refresh();
  }

  function removed(name: string) {
    setNotice(`${name} removed from the program.`);
    focusAfterRemoval.current = true;
    router.refresh();
  }

  const memberCount = `${members.length} ${members.length === 1 ? "volunteer" : "volunteers"}`;

  return (
    <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="members-title">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-6">
          <h2 id="members-title" tabIndex={-1} className="control-focus scroll-mt-4 rounded-sm text-2xl font-semibold tracking-tight">
            Members
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-600">{memberCount}</span>
            <a href={`/api/programs/${programId}/roster.csv`} download className="action-secondary">
              Download roster CSV
            </a>
            <a href="#add-member-title" className="action-primary">Add volunteer</a>
          </div>
        </div>
        {members.length > 0 ? (
          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            {members.map((member) => (
              <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-800">
                    <UserRound aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-semibold wrap-break-word">{member.name}</h3>
                    <p className="text-sm wrap-break-word text-slate-600">{member.email}</p>
                  </div>
                </div>
                <RemoveMemberButton programId={programId} member={member} onRemoved={removed} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t border-slate-200 px-5 py-8 text-base text-slate-600 sm:px-6">No members yet.</p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="add-member-title">
        <h2 id="add-member-title" tabIndex={-1} className="control-focus scroll-mt-4 rounded-sm text-xl font-semibold tracking-tight">
          Add a volunteer
        </h2>
        <p className="mt-2 text-base leading-relaxed text-slate-600">Use the email they registered with.</p>
        <form method="post" onSubmit={add} className="mt-5 space-y-3">
          <label htmlFor="member-email" className="block text-sm font-medium text-slate-800">Volunteer email</label>
          <input
            ref={emailInput}
            id="member-email"
            name="email"
            type="email"
            maxLength={254}
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "member-add-error" : undefined}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600"
          />
          {error && <p id="member-add-error" role="alert" className="text-sm font-medium text-red-700">{error}</p>}
          <button type="submit" disabled={adding} className={`${primary} w-full`}>
            <UserRoundPlus aria-hidden="true" className="size-4" />
            {adding ? "Adding…" : "Add volunteer"}
          </button>
        </form>
        <p role="status" className="mt-3 text-sm font-medium text-emerald-900 empty:mt-0">{notice}</p>
      </section>
    </div>
  );
}

function RemoveMemberButton({
  programId,
  member,
  onRemoved,
}: {
  programId: string;
  member: Member;
  onRemoved: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const failure = await saveMembership(programId, { method: "DELETE", payload: { userId: member.user_id } });
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    setOpen(false);
    onRemoved(member.name);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => {
      if (busy) return;
      setError(undefined);
      setOpen(nextOpen);
    }}>
      <Dialog.Trigger asChild>
        <button type="button" aria-label={`Remove ${member.name}`} className={secondary}>
          <UserMinus aria-hidden="true" className="size-4" />
          Remove
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/45" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-xl sm:p-8">
          <Dialog.Title className="text-2xl font-semibold tracking-tight">Remove volunteer</Dialog.Title>
          <Dialog.Description className="mt-2 text-base leading-relaxed text-slate-600">
            Remove {member.name} from this program. Their signup history stays intact.
          </Dialog.Description>
          <form method="post" onSubmit={remove} className="mt-6 space-y-4">
            {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Dialog.Close asChild>
                <button type="button" disabled={busy} className={secondary}>Cancel</button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={busy}
                className={`${focus} min-h-10 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60`}
              >
                {busy ? "Removing…" : "Remove volunteer"}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
