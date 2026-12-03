"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const resources: Record<string, string> = {
  dashboard: "the dashboard",
  programs: "programs",
  "my-programs": "your programs",
  shifts: "shifts",
  alerts: "alerts",
};

export default function RouteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const path = usePathname();
  const [, section, detail] = path.split("/");
  const resource = detail && section === "shifts" ? "this shift"
    : detail === "requests" && section === "programs" ? "join requests"
    : detail && section === "programs" ? "this program"
    : resources[section] ?? "this page";

  return (
    <main className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10">
      <section className="max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6" aria-labelledby="load-error-title">
        <h1 id="load-error-title" className="text-2xl font-semibold tracking-tight">We couldn’t load {resource}.</h1>
        <p className="text-sm text-slate-600">Try again to reload this page.</p>
        {error.digest && <p className="text-sm wrap-anywhere text-slate-600">Error reference {error.digest}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={retry} className="action-primary">Try again</button>
          <Link href="/" className="action-secondary">Go to home</Link>
        </div>
      </section>
    </main>
  );
}
