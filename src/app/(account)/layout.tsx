import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { accountDestination } from "@/lib/account-destination";
import { getCurrentUser } from "@/server/auth/current-user";

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (user) redirect(accountDestination(user.role));

  return (
    <main className="px-5 py-10 sm:py-16">
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {children}
      </div>
    </main>
  );
}
