import Link from "next/link";

import { accountDestination } from "@/lib/account-destination";
import { getCurrentUser } from "@/server/auth/current-user";

export default async function Home() {
  const user = await getCurrentUser();

  return (
    <main className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Volunteer Scheduling</h1>
      <Link
        href={user ? accountDestination(user.role) : "/my-programs"}
        className="mt-6 inline-flex items-center rounded-lg bg-emerald-800 px-4 py-2.5 font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
      >
        {user?.role === "coordinator" ? "Manage programs" : "My Programs"}
      </Link>
    </main>
  );
}
