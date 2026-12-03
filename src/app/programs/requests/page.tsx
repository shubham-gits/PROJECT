import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { loginHref } from "@/lib/login-destination";
import { getCurrentUser } from "@/server/auth/current-user";
import { listProgramJoinRequests } from "@/server/memberships";

import { RequestQueue } from "./request-queue";

export const metadata: Metadata = { title: "Join requests | Volunteer Scheduling" };

export default async function ProgramJoinRequestsPage() {
  const user = await getCurrentUser();
  if (!user) redirect(loginHref("/programs/requests", { role: "coordinator" }));
  if (user.role !== "coordinator") redirect("/my-programs");

  const requests = await listProgramJoinRequests(user);
  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <Link href="/programs" className="control-focus rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4">
        All programs
      </Link>
      <RequestQueue requests={requests} />
    </main>
  );
}
