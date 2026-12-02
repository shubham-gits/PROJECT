import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { accountDestination } from "@/lib/account-destination";
import { loginHref, pagePath } from "@/lib/login-destination";
import { getCurrentUser } from "@/server/auth/current-user";
import { listPrograms } from "@/server/programs";

import { ProgramManager } from "./program-manager";

export const metadata: Metadata = { title: "Programs | Volunteer Scheduling" };

export default async function ProgramsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const filters = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(pagePath("/programs", filters)));
  if (user.role !== "coordinator") redirect(accountDestination(user.role));

  const programs = await listPrograms(user, { includeArchived: "true" });

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
      <ProgramManager showArchived={filters.status === "archived"} programs={programs.map(({ id, name, description, archived_at }) => ({
        id, name, description, archived: archived_at !== null,
      }))} />
    </main>
  );
}
