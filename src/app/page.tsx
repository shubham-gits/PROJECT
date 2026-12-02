import { ArrowUpRight, ClipboardList, HandHeart } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { loginHref } from "@/lib/login-destination";
import { getCurrentUser } from "@/server/auth/current-user";

const entries = [
  { role: "volunteer", title: "Volunteers", copy: "Find shifts in your programs and see what you’ve signed up for.", action: "Sign in as a volunteer", Icon: HandHeart },
  { role: "coordinator", title: "Coordinators", copy: "Manage schedules, rosters, and shifts that still need volunteers.", action: "Sign in as a coordinator", Icon: ClipboardList },
] as const;

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-16">
      <header className="rounded-3xl bg-emerald-950 px-6 py-9 text-white sm:px-10 sm:py-12">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Volunteer Scheduling</h1>
        <p className="mt-3 max-w-lg text-emerald-50">Find shifts, see where help is needed, and coordinate schedules for community programs.</p>
      </header>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {entries.map(({ role, title, copy, action, Icon }) => (
          <section key={role} aria-labelledby={`${role}-title`} className="flex flex-col items-start rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
            <Icon aria-hidden="true" className="size-6 text-emerald-800" />
            <h2 id={`${role}-title`} className="mt-3 text-xl font-semibold tracking-tight">{title}</h2>
            <p className="mt-2 mb-5 text-sm text-slate-600 sm:min-h-10">{copy}</p>
            <Link href={loginHref(undefined, { role })} className="action-primary gap-2">
              {action}<ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
            {role === "volunteer" && <Link href="/register" className="control-focus mt-3 rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4">Create a volunteer account</Link>}
          </section>
        ))}
      </div>
    </main>
  );
}
