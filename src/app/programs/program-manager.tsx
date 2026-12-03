"use client";

import { FolderOpen } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { NavigationPending } from "@/components/navigation-pending";

import { ProgramAction, type ManagedProgram, type ProgramActionKind } from "./program-action";

export function ProgramManager({ programs }: { programs: ManagedProgram[] }) {
  const router = useRouter();
  const showArchived = useSearchParams().get("status") === "archived";
  const [notice, setNotice] = useState<{ message: string; programId?: string }>();
  const [createdPrograms, setCreatedPrograms] = useState<ManagedProgram[]>([]);
  const selectedFilter = useRef<HTMLAnchorElement>(null);
  const focusAfterMove = useRef(false);
  const refreshAfterCreate = useRef(false);
  const loadedIds = new Set(programs.map(({ id }) => id));
  const listing = [...createdPrograms.filter(({ id }) => !loadedIds.has(id)), ...programs];
  const visible = listing.filter(({ archived }) => archived === showArchived);
  const archivedCount = listing.filter(({ archived }) => archived).length;

  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    selectedFilter.current?.focus();
  }, [programs]);

  useEffect(() => {
    if (showArchived || !refreshAfterCreate.current) return;
    refreshAfterCreate.current = false;
    router.refresh();
  }, [router, showArchived]);

  function programSaved(message: string, kind: ProgramActionKind, saved: ManagedProgram) {
    setCreatedPrograms(current => kind === "create"
      ? [saved, ...current]
      : current.map(program => program.id === saved.id ? saved : program));
    setNotice({ message, programId: kind === "create" ? saved.id : undefined });
    if (kind === "create" && showArchived) {
      // Let the Active tab render the saved program before starting the server refresh.
      refreshAfterCreate.current = true;
      window.history.pushState(null, "", "/programs");
      return;
    }
    focusAfterMove.current = kind === "archive" || kind === "restore";
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Programs</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/programs/requests" className="action-secondary relative">Join requests<NavigationPending /></Link>
          <ProgramAction kind="create" onSaved={programSaved} />
        </div>
      </div>

      <div className="mb-5 mt-7 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Program status" className="flex max-w-full flex-wrap rounded-lg border border-slate-200 bg-white p-1">
          {[
            { archived: false, label: "Active", count: listing.length - archivedCount, href: "/programs" },
            { archived: true, label: "Archived", count: archivedCount, href: "/programs?status=archived" },
          ].map(({ archived, label, count, href }) => (
            <Link
              key={label}
              href={href}
              prefetch={false}
              ref={showArchived === archived ? selectedFilter : undefined}
              aria-current={showArchived === archived ? "page" : undefined}
              aria-label={`${label}, ${count} ${count === 1 ? "program" : "programs"}`}
              onNavigate={event => {
                event.preventDefault();
                setNotice(undefined);
                if (showArchived !== archived) window.history.pushState(null, "", href);
              }}
              className="control-focus inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 aria-current:bg-emerald-50 aria-current:text-emerald-900"
            >
              {label} <span className="ml-1 tabular-nums">{count}</span>
            </Link>
          ))}
        </nav>
        <p role="status" className="text-sm font-medium text-emerald-900">
          {notice?.message}
          {notice?.programId && (
            <Link href={`/programs/${notice.programId}`} className="control-focus ml-2 rounded-sm underline underline-offset-4">
              View program
            </Link>
          )}
        </p>
      </div>

      {visible.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
          <FolderOpen aria-hidden="true" className="mx-auto mb-4 size-8 text-emerald-800" />
          <h2 className="text-xl font-semibold">{showArchived ? "No archived programs" : "No active programs"}</h2>
          <p className="mt-2 text-base text-slate-600">
            {showArchived ? "Programs you archive will appear here." : "Create a program to start organizing volunteer work."}
          </p>
        </section>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {visible.map((program) => (
            <li key={program.id} className="flex flex-wrap items-start justify-between gap-4 p-5 sm:flex-nowrap sm:p-6">
              <div className="flex min-w-0 flex-1 items-start gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-800">
                  <FolderOpen aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold wrap-break-word">
                    <Link href={`/programs/${program.id}`} className="rounded-sm underline decoration-slate-300 underline-offset-4 hover:text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                      {program.name}
                    </Link>
                  </h2>
                  <p className="mt-1 text-base leading-relaxed wrap-break-word whitespace-pre-wrap text-slate-600">{program.description}</p>
                </div>
              </div>
              <div className="ml-14 flex min-w-0 flex-wrap items-center gap-2 sm:ml-0 sm:shrink-0">
                <ProgramAction kind="edit" program={program} onSaved={programSaved} />
                <ProgramAction kind={program.archived ? "restore" : "archive"} program={program} onSaved={programSaved} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
