import type { ReactNode } from "react";

import { shiftLabels } from "@/lib/shift-state";
import type { ShiftTimelineEvent } from "@/server/shifts";

const eventLabels: Record<ShiftTimelineEvent["type"], string> = {
  created: "Shift created",
  updated: "Shift updated",
  signup: "Signup added",
  cancellation: "Signup cancelled",
  state_changed: "Fill state changed",
  closed: "Shift closed",
  note: "Note added",
};

export function ShiftTimeline({ events, timeZone, children }: {
  events: ShiftTimelineEvent[];
  timeZone: string;
  children?: ReactNode;
}) {
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });
  return (
    <section aria-labelledby="shift-timeline" className="mt-8">
      <h2 id="shift-timeline" className="mb-3 text-2xl font-semibold tracking-tight">Timeline</h2>
      <div className={`grid items-start gap-5 ${children ? "lg:grid-cols-[minmax(0,1fr)_20rem]" : ""}`}>
        {events.length ? (
          <ol className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {events.map((event) => (
              <li key={event.id} className="px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h3 className="font-semibold">{eventLabels[event.type]}</h3>
                  <time dateTime={event.created_at.toISOString()} className="text-sm text-slate-600">{time.format(event.created_at)}</time>
                </div>
                <p className="mt-1 text-sm wrap-break-word text-slate-600">
                  By {event.actor_name}{event.volunteer_name && ` · Volunteer ${event.volunteer_name}`}
                </p>
                {event.from_state && event.to_state && (
                  <p className="mt-2 text-sm text-slate-700">{shiftLabels[event.from_state]} → {shiftLabels[event.to_state]}</p>
                )}
                {event.note && <p className="mt-2 text-sm wrap-break-word whitespace-pre-wrap text-slate-800">{event.note}</p>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No events recorded for this shift.</p>
        )}
        {children}
      </div>
    </section>
  );
}
