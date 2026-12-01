"use client";

import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { Dialog } from "radix-ui";
import { type FormEvent, useState } from "react";

export type ManagedProgram = { id: string; name: string; description: string; archived: boolean };
export type ProgramActionKind = "create" | "edit" | "archive" | "restore";
type ProgramActionProps = (
  { kind: "create" } | { kind: "edit" | "archive" | "restore"; program: ManagedProgram }
) & { onSaved: (message: string, kind: ProgramActionKind) => void };
type Problem = { message: string; fields?: { name?: string[]; description?: string[] } };

const actions = {
  create: { label: "New program", title: "Create program", submit: "Create program", notice: "Program created.", icon: Plus },
  edit: { label: "Edit", title: "Edit program", submit: "Save changes", notice: "Program updated.", icon: Pencil },
  archive: { label: "Archive", title: "Archive program", submit: "Archive program", notice: "Program archived.", icon: Archive },
  restore: { label: "Restore", title: "Restore program", submit: "Restore program", notice: "Program restored.", icon: ArchiveRestore },
};

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const primary = `${focus} inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60`;
const secondary = `${focus} inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60`;
const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600";

export function ProgramAction(props: ProgramActionProps) {
  const { kind, onSaved } = props;
  const program = "program" in props ? props.program : undefined;
  const action = actions[kind];
  const ActionIcon = action.icon;
  const editsDetails = kind === "create" || kind === "edit";
  const description = kind === "archive"
    ? `Hide ${program?.name} from active lists. Its shifts and memberships will stay attached.`
    : kind === "restore"
      ? `Return ${program?.name} to active program lists.`
      : "Members can see the program name and description.";

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Problem>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      const endpoint = kind === "create"
        ? "/api/programs"
        : `/api/programs/${program?.id}${editsDetails ? "" : `/${kind}`}`;
      const response = await fetch(endpoint, {
        method: kind === "edit" ? "PATCH" : "POST",
        ...(editsDetails && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(form)),
        }),
      });
      if (!response.ok) {
        const result: { error?: Problem } | null = await response.json().catch(() => null);
        setError(result?.error ?? { message: "Couldn’t save the program. Please try again." });
        return;
      }
      setOpen(false);
      onSaved(action.notice, kind);
    } catch {
      setError({ message: "Couldn’t reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => {
      if (busy) return;
      setError(undefined);
      setOpen(nextOpen);
    }}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={program ? `${action.label} ${program.name}` : undefined}
          className={kind === "create" ? primary : secondary}
        >
          <ActionIcon aria-hidden="true" className="size-4" />
          {action.label}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/45" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-xl sm:p-8">
          <Dialog.Title className="text-2xl font-semibold tracking-tight">{action.title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-base leading-relaxed text-slate-600">{description}</Dialog.Description>
          <form method="post" onSubmit={submit} className="mt-6 space-y-5">
            {editsDetails && (
              <>
                <label className="block space-y-2 text-sm font-medium text-slate-800">
                  Program name
                  <input
                    name="name"
                    defaultValue={program?.name}
                    maxLength={100}
                    required
                    aria-invalid={Boolean(error?.fields?.name)}
                    aria-describedby={error?.fields?.name ? "program-name-error" : undefined}
                    className={`mt-2 ${inputClass}`}
                  />
                </label>
                {error?.fields?.name && <p id="program-name-error" className="text-sm text-red-700">{error.fields.name[0]}</p>}
                <label className="block space-y-2 text-sm font-medium text-slate-800">
                  Description
                  <textarea
                    name="description"
                    defaultValue={program?.description}
                    maxLength={2000}
                    required
                    rows={4}
                    aria-invalid={Boolean(error?.fields?.description)}
                    aria-describedby={error?.fields?.description ? "program-description-error" : undefined}
                    className={`mt-2 resize-y ${inputClass}`}
                  />
                </label>
                {error?.fields?.description && (
                  <p id="program-description-error" className="text-sm text-red-700">{error.fields.description[0]}</p>
                )}
              </>
            )}
            {error && <p role="alert" className="text-sm font-medium text-red-700">{error.message}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Dialog.Close asChild>
                <button type="button" disabled={busy} className={secondary}>Cancel</button>
              </Dialog.Close>
              <button type="submit" disabled={busy} className={primary}>{busy ? "Saving…" : action.submit}</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
