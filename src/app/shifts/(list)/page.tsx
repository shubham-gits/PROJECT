import { ChevronDown, ChevronRight, Plus, SlidersHorizontal } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { NavigationPending } from "@/components/navigation-pending";
import { RefreshAt } from "@/components/refresh-at";
import { ShiftStatus } from "@/components/shift-status";
import { loginHref, pagePath } from "@/lib/login-destination";
import { shiftLabels } from "@/lib/shift-state";
import { getCurrentUser } from "@/server/auth/current-user";
import { now, organizationTimeZone } from "@/server/clock";
import { DomainError } from "@/server/errors";
import { listPrograms } from "@/server/programs";
import { discoverShifts } from "@/server/shift-discovery";

import { JoinWaitlistButton } from "./join-waitlist-button";

export const metadata: Metadata = { title: "Shifts | Volunteer Scheduling" };

const path = "/shifts";
const field = "form-control mt-1.5";
const periods = [
  { value: "current", label: "Current & upcoming" },
  { value: "past", label: "Past shifts" },
  { value: "all", label: "All shifts" },
] as const;
const sortOptions = [
  { value: "date", label: "Date" },
  { value: "start", label: "Start time" },
  { value: "state", label: "Status" },
] as const;
const orderOptions = [
  { value: "asc", label: "Ascending" },
  { value: "desc", label: "Descending" },
] as const;

export default async function ShiftsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = { ...await searchParams };
  const user = await getCurrentUser();
  if (!user) redirect(loginHref(pagePath(path, filters)));
  for (const name of ["programId", "state", "from", "to"]) {
    if (filters[name] === "") delete filters[name];
  }
  const explicitPeriod = filters.period !== undefined;
  const historyFilter = filters.state === "closed" || filters.state === "past" || filters.from || filters.to;
  filters.period ??= user.role === "coordinator" && historyFilter ? "all" : "current";
  const reference = now();
  const [programs, query] = await Promise.all([
    listPrograms(user, { includeArchived: "true" }),
    discoverShifts(user, filters, reference).then((result) => ({ result })).catch((error: unknown) => {
      if (error instanceof DomainError && error.code === "NOT_FOUND") notFound();
      if (error instanceof DomainError && error.code === "VALIDATION") {
        return { error: Object.values(error.fields ?? {}).flat()[0] ?? error.message };
      }
      throw error;
    }),
  ]);

  const value = (name: string) => typeof filters[name] === "string" ? filters[name] : undefined;
  const period = value("period") ?? "current";
  const pageHref = (page: number, nextPeriod = period) => {
    const params = new URLSearchParams();
    for (const [key, setting] of Object.entries(filters)) {
      if (typeof setting === "string" && setting && key !== "page" && key !== "period") params.set(key, setting);
    }
    if (explicitPeriod || nextPeriod !== period) params.set("period", nextPeriod);
    if (nextPeriod !== period) params.delete("state");
    if (page > 1) params.set("page", String(page));
    return params.size ? `${path}?${params}` : path;
  };
  const result = "result" in query ? query.result : undefined;
  const errorMessage = "error" in query ? query.error : undefined;
  const resultsHref = pageHref(result?.page ?? 1);
  const lastPage = result ? Math.ceil(result.total / result.pageSize) : 0;
  const pageSize = result?.pageSize ?? 20;
  const pageSizes = [...new Set([10, 20, 50, pageSize])].sort((a, b) => a - b);
  const programId = value("programId")?.toLowerCase() ?? "";
  const from = value("from");
  const to = value("to");
  const sort = value("sort") ?? "date";
  const order = value("order") ?? "asc";
  const program = programs.find(({ id }) => id === programId);
  const statuses = Object.entries(shiftLabels);
  const state = statuses.find(([key]) => key === value("state"))?.[1];
  const statusOptions = statuses.filter(([key]) => {
    const historical = key === "past" || key === "closed";
    return period === "past" ? historical : period === "all" || !historical;
  });
  const sortLabel = sortOptions.find(option => option.value === sort)?.label.toLowerCase();
  const appliedFilters = [
    { name: "program", label: program && (program.archived_at ? `${program.name} (archived)` : program.name) },
    { name: "state", label: state },
    { name: "from", label: from && `From ${from}` },
    { name: "to", label: to && `Through ${to}` },
    { name: "sort", label: sort !== "date" && sortLabel && `Sort by ${sortLabel}` },
    { name: "order", label: order === "desc" && "Descending order" },
    { name: "pageSize", label: pageSize !== 20 && `${pageSize} shifts per page` },
  ].filter(({ label }) => Boolean(label));
  const timeZone = organizationTimeZone();
  const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Shifts</h1>
          <p className="mt-2 text-sm text-slate-600">Dates and times use {timeZone}.</p>
        </div>
        {user.role === "coordinator" && (
          <Link href="/shifts/new" className="action-primary gap-2"><Plus aria-hidden="true" className="size-4" />Create shift</Link>
        )}
      </header>

      <nav aria-label="Shift period" className="mb-4 flex flex-wrap gap-2">
        {periods.map(({ value, label }) => (
          <Link key={value} href={pageHref(1, value)} aria-current={period === value ? "page" : undefined}
            className={period === value ? "action-primary" : "action-secondary"}>
            {label}
          </Link>
        ))}
      </nav>

      <Form id="clear-shift-filters" action={path} />
      <Form key={JSON.stringify(filters)} action={path} role="search" aria-label="Find shifts" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <input type="hidden" name="period" value={period} />
        <label className="block text-sm font-medium text-slate-800">
          Program name or location
          <input name="q" type="search" defaultValue={value("q")} className={field} />
        </label>

        {errorMessage && <p role="alert" className="feedback-error mt-3">{errorMessage}</p>}

        <details open={Boolean(errorMessage)} className="group mt-3 rounded-xl border border-slate-200">
          <summary className="control-focus flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              Filters
            </span>
            <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
          </summary>
          <div className="grid gap-4 border-t border-slate-200 p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-4">
            <label className="text-sm font-medium text-slate-800">
              Program
              <select name="programId" defaultValue={programId} className={field}>
                <option value="">All active programs</option>
                {programs.map(({ id, name, archived_at }) => (
                  <option key={id} value={id}>{name}{archived_at ? " (archived)" : ""}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Status
              <select name="state" defaultValue={value("state") ?? ""} className={field}>
                <option value="">All statuses</option>
                {statusOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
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
              <select name="sort" defaultValue={sort} className={field}>
                {sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Order
              <select name="order" defaultValue={order} className={field}>
                {orderOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Shifts per page
              <select name="pageSize" defaultValue={pageSize} className={field}>
                {pageSizes.map(size => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
          </div>
        </details>

        {result && appliedFilters.length > 0 && (
          <ul aria-label="Applied shift filters" className="mt-3 flex flex-wrap gap-2">
            {appliedFilters.map(({ name, label }) => (
              <li key={name} className="max-w-full rounded-full bg-slate-100 px-3 py-1 text-xs font-medium wrap-break-word text-slate-700">
                {label}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="submit" form="clear-shift-filters" className="action-secondary">Clear filters</button>
          <button type="submit" className="action-primary">Apply filters</button>
        </div>
      </Form>

      {result && (
        <section className="mt-7" aria-labelledby="shift-results">
          <RefreshAt reference={reference} deadlines={result.items.flatMap(shift =>
            shift.waitlist ? [shift.starts_at, shift.ends_at] : [shift.ends_at],
          )} />
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="shift-results" className="text-2xl font-semibold tracking-tight">Matching shifts</h2>
            <p className="text-sm text-slate-600">{result.total} {result.total === 1 ? "match" : "matches"}</p>
          </div>
          {result.items.length > 0 ? (
            <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
              {result.items.map((shift) => {
                const rowId = `shift-result-${shift.id}`;
                const details = pagePath(`/shifts/${shift.id}`, { fromSearch: resultsHref });
                return (
                  <li key={shift.id} className="flex flex-col first:rounded-t-2xl last:rounded-b-2xl sm:flex-row sm:items-center">
                    <Link
                      href={details}
                      aria-labelledby={`${rowId}-location`}
                      aria-describedby={`${rowId}-program ${rowId}-time ${rowId}-status`}
                      className="group control-focus relative grid min-w-0 flex-1 items-center gap-3 rounded-[inherit] px-4 py-4 hover:bg-emerald-50/60 focus-visible:bg-emerald-50/60 focus-visible:outline-offset-[-3px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:px-6"
                    >
                      <div className="min-w-0">
                        <h3 id={`${rowId}-location`} className="font-semibold wrap-break-word text-emerald-800 underline decoration-emerald-800/35 underline-offset-4 group-hover:decoration-emerald-800">
                          {shift.location}
                        </h3>
                        <p id={`${rowId}-program`} className="mt-1 text-sm wrap-break-word text-slate-600">{shift.program_name}</p>
                      </div>
                      <p id={`${rowId}-time`} className="text-sm text-slate-700">{dateTime.formatRange(shift.starts_at, shift.ends_at)}</p>
                      <div className="flex items-center justify-between gap-3">
                        <div id={`${rowId}-status`} className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end sm:gap-1">
                          <ShiftStatus state={shift.state} />
                          <span className="text-xs text-slate-600">{shift.signup_count} / {shift.required_headcount} volunteers</span>
                        </div>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-emerald-800" />
                      </div>
                      <NavigationPending />
                    </Link>
                    {shift.waitlist && (
                      <div className="min-w-0 px-4 pb-4 sm:py-3 sm:pl-0 sm:pr-6">
                        {shift.waitlist === "join" && <JoinWaitlistButton shiftId={shift.id} location={shift.location} />}
                        {shift.waitlist === "queued" && <p className="text-sm font-medium text-emerald-900">On waitlist</p>}
                        {shift.waitlist === "offered" && <Link href={`${details}#shift-signup-action`} className="action-primary">View waitlist offer</Link>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <p className="font-semibold">{result.total > 0 ? "No shifts on this page" : "No shifts match these filters"}</p>
              {result.total > 0 && <Link href={pageHref(lastPage)} className="control-focus mt-3 inline-block rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4">Go to page {lastPage}</Link>}
            </div>
          )}
          {lastPage > 1 && result.page <= lastPage && (
            <nav aria-label="Shift pages" className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {result.page > 1 && <Link href={pageHref(result.page - 1)} prefetch={false} className="action-secondary">Previous</Link>}
              <span className="text-sm text-slate-700">Page {result.page} of {lastPage}</span>
              {result.page < lastPage && <Link href={pageHref(result.page + 1)} prefetch={false} className="action-secondary">Next</Link>}
            </nav>
          )}
        </section>
      )}
    </main>
  );
}
