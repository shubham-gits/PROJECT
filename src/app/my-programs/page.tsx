import { Archive, FolderOpen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NavigationPending } from "@/components/navigation-pending";
import { RequestToJoinButton } from "@/components/program-join-actions";
import { loginHref, pagePath } from "@/lib/login-destination";
import { getCurrentUser } from "@/server/auth/current-user";
import { listProgramDirectory } from "@/server/memberships";
import { listPrograms } from "@/server/programs";

export const metadata: Metadata = { title: "My Programs | Volunteer Scheduling" };

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const path = "/my-programs";
const browsePath = `${path}?view=browse`;

export default async function MyProgramsPage({
  searchParams,
}: {
  searchParams: Promise<{ includeArchived?: string | string[]; view?: string | string[] }>;
}) {
  const filters = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(pagePath(path, filters)));

  if (user.role === "coordinator") {
    return (
      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
        <section className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8" aria-labelledby="volunteer-title">
          <h1 id="volunteer-title" className="text-3xl font-semibold tracking-tight">My Programs</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">
            Sign in with a volunteer account to view its programs.
          </p>
          <Link href="/programs" className="action-secondary mt-4">Manage programs</Link>
        </section>
      </main>
    );
  }

  const browsing = filters.view === "browse";
  const showArchived = !browsing && filters.includeArchived === "true";
  const programs = browsing ? await listProgramDirectory(user) :
    (await listPrograms(user, showArchived ? { includeArchived: "true" } : {}))
      .map(program => ({ ...program, joined: true, request_status: null }));
  const programCount = `${programs.length} ${showArchived ? "" : "active "}${programs.length === 1 ? "program" : "programs"}`;

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4 sm:mb-9">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{browsing ? "Browse programs" : "My Programs"}</h1>
          {programs.length > 0 && <p className="mt-2 text-base text-slate-600">{programCount}</p>}
        </div>
        {!browsing && (
          <Link href={showArchived ? path : `${path}?includeArchived=true`} prefetch={false} className="action-secondary gap-2">
            <Archive aria-hidden="true" className="size-4 text-emerald-800" />
            {showArchived ? "Hide archived" : "Include archived"}
          </Link>
        )}
      </div>
      <nav aria-label="Program views" className="mb-5 flex flex-wrap gap-2">
        <Link href={path} className={browsing ? "action-secondary" : "action-primary"} aria-current={browsing ? undefined : "page"}>
          My Programs
        </Link>
        <Link href={browsePath} className={`relative ${browsing ? "action-primary" : "action-secondary"}`} aria-current={browsing ? "page" : undefined}>
          Browse programs
          <NavigationPending />
        </Link>
      </nav>
      {programs.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 sm:gap-5">
          {programs.map((program) => (
            <li key={program.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-10 place-items-center rounded-lg bg-emerald-50 text-emerald-800">
                  <FolderOpen aria-hidden="true" className="size-5" />
                </span>
                {program.archived_at && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">Archived</span>
                )}
                {browsing && program.joined && (
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-900">Joined</span>
                )}
              </div>
              <h2 className="mt-4 text-xl font-semibold wrap-break-word text-slate-950">
                {program.joined ? <Link
                  href={`/programs/${program.id}`}
                  className={`${focus} rounded-sm underline decoration-slate-300 underline-offset-4 hover:text-emerald-800`}
                >
                  {program.name}
                </Link> : program.name}
              </h2>
              <p className="mt-2 text-base leading-relaxed wrap-break-word whitespace-pre-wrap text-slate-600">{program.description}</p>
              {!program.joined && (
                <div className="mt-4">
                  {program.request_status === "pending" && <p className="text-sm font-medium text-amber-900">Request pending</p>}
                  {program.request_status === "declined" && <p className="text-sm font-medium text-slate-700">Request declined</p>}
                  {program.request_status === null && <RequestToJoinButton programId={program.id} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm" aria-labelledby="empty-title">
          <FolderOpen aria-hidden="true" className="mx-auto mb-4 size-8 text-emerald-800" />
          <h2 id="empty-title" className="text-xl font-semibold">
            {showArchived ? "No programs yet" : "No active programs"}
          </h2>
          {browsing ? <p className="mt-2 text-slate-600">Check back when a coordinator opens a program.</p> : (
            <p className="mx-auto mt-2 max-w-md leading-relaxed text-slate-600">Browse programs to find one you’d like to join.</p>
          )}
        </section>
      )}
    </main>
  );
}
