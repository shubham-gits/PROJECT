import Link from "next/link";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/server/auth/current-user";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Volunteer Scheduling</h1>
      <p className="mt-3 max-w-lg text-slate-600">Find shifts, see where volunteers are needed and manage schedules for community programs.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/login" className="action-primary">Sign in</Link>
        <Link href="/register" className="action-secondary">Create a volunteer account</Link>
      </div>
    </main>
  );
}
