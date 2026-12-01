import { HandHeart } from "lucide-react";
import Link from "next/link";

import { accountDestination } from "@/lib/account-destination";
import { countAlerts } from "@/server/alerts";
import { getCurrentUser } from "@/server/auth/current-user";

import { SignOutButton } from "./account-controls";

const accountLink = "rounded-md px-2 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-800";

export async function SiteHeader() {
  const user = await getCurrentUser();
  const alertCount = user ? await countAlerts(user) : 0;

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-md font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-800 text-white">
            <HandHeart aria-hidden="true" className="size-5" />
          </span>
          Volunteer Scheduling
        </Link>
        <nav aria-label="Main navigation" className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          {user ? (
            <>
              <Link href={accountDestination(user.role)} className={accountLink}>
                {user.role === "volunteer" ? "My Programs" : "Programs"}
              </Link>
              <Link href="/shifts" className={accountLink}>Shifts</Link>
              <Link href="/dashboard" className={accountLink}>Dashboard</Link>
              <Link href="/alerts" className={`${accountLink} inline-flex items-center gap-1.5`}>
                Alerts
                <span className={`min-w-5 rounded-full px-1.5 py-0.5 text-center text-xs tabular-nums ${alertCount ? "bg-amber-100 text-amber-950" : "bg-slate-100 text-slate-700"}`}>
                  {alertCount}
                </span>
              </Link>
              <span className="max-w-32 truncate text-sm text-slate-600 sm:max-w-48">{user.name}</span>
              <SignOutButton />
            </>
          ) : (
            <>
              <Link href="/login" className="rounded-md px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-800">
                Sign in
              </Link>
              <Link href="/register" className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                Register
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
