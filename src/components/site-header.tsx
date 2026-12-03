import { HandHeart } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { countAlerts, getAlertPreview } from "@/server/alerts";
import { getCurrentUser } from "@/server/auth/current-user";

import { SiteNavigation } from "./site-navigation";

async function AccountNavigation() {
  const user = await getCurrentUser();
  const alertCount = !user ? 0 : user.role === "coordinator" ? (await getAlertPreview(user)).total : await countAlerts(user);
  return <SiteNavigation account={user && { name: user.name, role: user.role }} alertCount={alertCount} />;
}

export function SiteHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="site-header-content mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:gap-4 sm:px-8">
        <Link
          href="/"
          className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-md text-sm font-semibold leading-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 sm:text-base"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-800 text-white">
            <HandHeart aria-hidden="true" className="size-5" />
          </span>
          <span>Volunteer Scheduling</span>
        </Link>
        <Suspense><AccountNavigation /></Suspense>
      </div>
    </header>
  );
}
