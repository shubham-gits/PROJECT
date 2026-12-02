import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ShiftForm } from "@/components/shift-form";
import { loginHref } from "@/lib/login-destination";
import { getCurrentUser } from "@/server/auth/current-user";
import { organizationTimeZone } from "@/server/clock";
import { listPrograms } from "@/server/programs";

export const metadata: Metadata = { title: "Create shift | Volunteer Scheduling" };

export default async function NewShiftPage() {
  const user = await getCurrentUser();
  if (!user) redirect(loginHref("/shifts/new", { role: "coordinator" }));
  if (user.role !== "coordinator") redirect("/shifts");

  const programs = (await listPrograms(user)).map(({ id, name }) => ({ id, name }));
  return (
    <main className="mx-auto max-w-3xl px-5 py-7 sm:px-8 sm:py-10">
      <Link href="/shifts" className="control-focus rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4">Back to shifts</Link>
      <h1 id="create-shift-title" className="my-4 text-4xl font-semibold tracking-tight sm:text-5xl">Create shift</h1>
      {programs.length ? (
        <ShiftForm programs={programs} timeZone={organizationTimeZone()} />
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <p className="text-slate-700">Create or restore an active program before scheduling a shift.</p>
          <Link href="/programs" className="action-primary mt-4">Manage programs</Link>
        </section>
      )}
    </main>
  );
}
