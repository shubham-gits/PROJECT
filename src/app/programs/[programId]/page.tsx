import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { accountDestination } from "@/lib/account-destination";
import { getCurrentUser } from "@/server/auth/current-user";
import { DomainError } from "@/server/errors";
import { listMembers } from "@/server/memberships";
import { getProgram } from "@/server/programs";

import { MemberManager } from "./member-manager";

export const metadata: Metadata = { title: "Program details | Volunteer Scheduling" };

export default async function ProgramDetailsPage({
  params,
}: {
  params: Promise<{ programId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { programId } = await params;
  const program = await getProgram(user, programId).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === "NOT_FOUND") notFound();
    throw error;
  });

  const coordinator = user.role === "coordinator";
  const members = coordinator ? await listMembers(user, program.id) : [];

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <Link
        href={accountDestination(user.role)}
        className="rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
      >
        {coordinator ? "All programs" : "My Programs"}
      </Link>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <h1 className="text-4xl font-semibold tracking-tight wrap-break-word sm:text-5xl">{program.name}</h1>
        {program.archived_at && (
          <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-medium text-slate-700">Archived</span>
        )}
      </div>
      <p className="mt-3 max-w-3xl text-base leading-relaxed wrap-break-word whitespace-pre-wrap text-slate-700">
        {program.description}
      </p>

      {coordinator && (
        <MemberManager
          programId={program.id}
          members={members.map(({ user_id, name, email }) => ({ user_id, name, email }))}
        />
      )}
    </main>
  );
}
