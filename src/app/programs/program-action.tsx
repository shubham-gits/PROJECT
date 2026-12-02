"use client";

import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { Dialog } from "radix-ui";
import { type FormEvent, useState } from "react";

export type ManagedProgram = { id: string; name: string; description: string; archived: boolean };
export type ProgramActionKind = "create" | "edit" | "archive" | "restore";
type ProgramActionProps = (
  { kind: "create" } | { kind: "edit" | "archive" | "restore"; program: ManagedProgram }
) & { onSaved: (message: string, kind: ProgramActionKind, program: ManagedProgram) => void };
type Problem = { message: string; fields?: { name?: string[]; description?: string[] } };
type SaveResult = { program: Omit<ManagedProgram, "archived"> & { archived_at: string | null } };

const actions = {
  create: { label: "New program", title: "Create program", submit: "Create program", notice: "Program created.", icon: Plus },
  edit: { label: "Edit", title: "Edit program", submit: "Save changes", notice: "Program updated.", icon: Pencil },
  archive: { label: "Archive", title: "Archive program", submit: "Archive program", notice: "Program archived.", icon: Archive },
  restore: { label: "Restore", title: "Restore program", submit: "Restore program", notice: "Program restored.", icon: ArchiveRestore },
};

const primary = "action-primary gap-2";
const secondary = "action-secondary gap-2";
const inputClass = "form-control aria-invalid:border-red-600";

export function ProgramAction(props: ProgramActionProps) {
  const { kind, onSaved } = props;
  const program = "program" in props ? props.program : undefined;
  const action = actions[kind];
  const ActionIcon = action.icon;
  const editsDetails = kind === "create" || kind === "edit";
  const description = kind === "archive"
    ? `Archive ${program?.name} to hide it from active lists and pause new shifts and signups. Existing shifts and memberships are preserved.`
    : kind === "restore"
      ? `Return ${program?.name} to active lists and allow scheduling and eligible signups again.`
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
      const { program: saved }: SaveResult = await response.json();
      setOpen(false);
      onSaved(action.notice, kind, {
        id: saved.id,
        name: saved.name,
        description: saved.description,
        archived: saved.archived_at !== null,
      });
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
          <Dialog.Description className="mt-2 text-base leading-relaxed wrap-break-word text-slate-600">{description}</Dialog.Description>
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
