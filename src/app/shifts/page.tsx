import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { shiftLabels } from "@/lib/shift-state";
import { getCurrentUser } from "@/server/auth/current-user";
import { organizationTimeZone } from "@/server/clock";
import { DomainError } from "@/server/errors";
import { listPrograms } from "@/server/programs";
import { discoverShifts } from "@/server/shift-discovery";

export const metadata: Metadata = { title: "Shifts | Volunteer Scheduling" };

const path = "/shifts";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const field = "mt-1.5 block min-h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-2 focus:outline-offset-1 focus:outline-emerald-800";
const secondary = `${focus} inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50`;
const primary = `${focus} min-h-10 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900`;
const stateStyles = {
  open: "bg-emerald-50 text-emerald-900",
  partial: "bg-amber-50 text-amber-900",
  filled: "bg-blue-50 text-blue-900",
  closed: "bg-slate-100 text-slate-700",
};

export default async function ShiftsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const filters = { ...await searchParams };
  for (const name of ["programId", "state", "from", "to"]) {
    if (filters[name] === "") delete filters[name];
  }
  const [programs, query] = await Promise.all([
    listPrograms(user, { includeArchived: "true" }),
    discoverShifts(user, filters).then((result) => ({ result })).catch((error: unknown) => {
      if (error instanceof DomainError && error.code === "NOT_FOUND") notFound();
      if (error instanceof DomainError && error.code === "VALIDATION") {
        return { error: Object.values(error.fields ?? {}).flat()[0] ?? error.message };
      }
      throw error;
    }),
  ]);

  const value = (name: string) => typeof filters[name] === "string" ? filters[name] : undefined;
  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    for (const [key, setting] of Object.entries(filters)) {
      if (typeof setting === "string" && setting && key !== "page") params.set(key, setting);
    }
    if (page > 1) params.set("page", String(page));
    return params.size ? `${path}?${params}` : path;
  };
  const result = "result" in query ? query.result : undefined;
  const lastPage = result ? Math.ceil(result.total / result.pageSize) : 0;
  const pageSize = result?.pageSize ?? 20;
  const pageSizes = [...new Set([10, 20, 50, pageSize])].sort((a, b) => a - b);
  const timeZone = organizationTimeZone();
  const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <header className="mb-6">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Shifts</h1>
        <p className="mt-2 text-sm text-slate-600">Dates and times use {timeZone}.</p>
      </header>

      <form id="clear-shift-filters" action={path} method="get" />
      <form key={JSON.stringify(filters)} action={path} method="get" role="search" aria-label="Find shifts" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-slate-800 lg:col-span-2">
            Program name or location
            <input name="q" type="search" defaultValue={value("q")} className={field} />
          </label>
          <label className="text-sm font-medium text-slate-800">
            Program
            <select name="programId" defaultValue={value("programId")?.toLowerCase() ?? ""} className={field}>
              <option value="">All active programs</option>
              {programs.map(({ id, name, archived_at }) => (
                <option key={id} value={id}>{name}{archived_at ? " (archived)" : ""}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-800">
            Fill state
            <select name="state" defaultValue={value("state") ?? ""} className={field}>
              <option value="">All fill states</option>
              {Object.entries(shiftLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {(["from", "to"] as const).map((name) => (
            <label key={name} className="text-sm font-medium text-slate-800">
              {name === "from" ? "From date" : "To date"}
              <input name={name} type="date" defaultValue={value(name)} className={field} />
            </label>
          ))}
          <label className="text-sm font-medium text-slate-800">
            Sort by
            <select name="sort" defaultValue={value("sort") ?? "date"} className={field}>
              <option value="date">Date</option>
              <option value="start">Start time</option>
              <option value="state">Fill state</option>
            </select>
          </label>
          <label className="text-sm font-medium text-slate-800">
            Order
            <select name="order" defaultValue={value("order") ?? "asc"} className={field}>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-slate-200 pt-4">
          <label className="text-sm font-medium text-slate-800">
            Shifts per page
            <select name="pageSize" defaultValue={pageSize} className={field}>
              {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" form="clear-shift-filters" className={secondary}>Clear filters</button>
            <button type="submit" className={primary}>Apply filters</button>
          </div>
        </div>
      </form>

      {"error" in query && (
        <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{query.error}</p>
      )}

      {result && (
        <section className="mt-7" aria-labelledby="shift-results">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="shift-results" className="text-2xl font-semibold tracking-tight">Matching shifts</h2>
            <p className="text-sm text-slate-600">{result.total} {result.total === 1 ? "match" : "matches"}</p>
          </div>
          {result.items.length > 0 ? (
            <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
              {result.items.map((shift) => (
                <li key={shift.id} className="grid items-center gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:px-6">
                  <div className="min-w-0">
                    <h3 className="font-semibold wrap-break-word">
                      <Link href={`/shifts/${shift.id}`} className={`${focus} rounded-sm text-emerald-800 underline decoration-emerald-800/35 underline-offset-4 hover:decoration-emerald-800`}>
                        {shift.location}
                      </Link>
                    </h3>
                    <p className="mt-1 text-sm wrap-break-word text-slate-600">{shift.program_name}</p>
                  </div>
                  <p className="text-sm text-slate-700">{dateTime.formatRange(shift.starts_at, shift.ends_at)}</p>
                  <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end sm:gap-1">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${stateStyles[shift.state]}`}>{shiftLabels[shift.state]}</span>
                    <span className="text-xs text-slate-600">{shift.signup_count} / {shift.required_headcount} volunteers</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <p className="font-semibold">{result.total > 0 ? "No shifts on this page" : "No shifts match these filters"}</p>
              {result.total > 0 && <Link href={pageHref(lastPage)} className={`${focus} mt-3 inline-block rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4`}>Go to page {lastPage}</Link>}
            </div>
          )}
          {lastPage > 1 && result.page <= lastPage && (
            <nav aria-label="Shift pages" className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {result.page > 1 && <Link href={pageHref(result.page - 1)} prefetch={false} className={secondary}>Previous</Link>}
              <span className="text-sm text-slate-700">Page {result.page} of {lastPage}</span>
              {result.page < lastPage && <Link href={pageHref(result.page + 1)} prefetch={false} className={secondary}>Next</Link>}
            </nav>
          )}
        </section>
      )}
    </main>
  );
}
