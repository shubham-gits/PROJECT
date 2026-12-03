"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ReviewJoinRequestActions } from "@/components/program-join-actions";
import type { ProgramJoinRequest } from "@/server/memberships";

export function RequestQueue({ requests }: { requests: ProgramJoinRequest[] }) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState("");

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="mt-5 text-4xl font-semibold tracking-tight sm:text-5xl">Join requests</h1>
      <p role="status" className="mt-3 text-sm font-medium text-emerald-900 empty:mt-0">{notice}</p>
      {requests.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-600">No pending join requests.</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {requests.map(request => (
            <li key={`${request.program_id}:${request.volunteer_id}`} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                <div className="min-w-0 wrap-break-word">
                  <h2 className="text-xl font-semibold">{request.volunteer_name}</h2>
                  <p className="text-sm wrap-anywhere text-slate-600">{request.volunteer_email}</p>
                  <p className="mt-2 text-sm text-slate-700">
                    Requested to join{" "}
                    <Link href={`/programs/${request.program_id}`} className="control-focus rounded-sm font-semibold text-emerald-800 underline underline-offset-4">
                      {request.program_name}
                    </Link>
                  </p>
                </div>
                <ReviewJoinRequestActions
                  programId={request.program_id}
                  volunteerId={request.volunteer_id}
                  onReviewed={decision => {
                    setNotice(decision === "approve"
                      ? `${request.volunteer_name} joined ${request.program_name}.`
                      : `Declined ${request.volunteer_name}’s request to join ${request.program_name}.`);
                    heading.current?.focus();
                    router.refresh();
                  }}
                />
              </div>
              <h3 className="mt-4 text-sm font-semibold">Other programs joined</h3>
              {request.other_programs.length ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {request.other_programs.map(program => (
                    <li key={program.id} className="min-w-0 max-w-full rounded-lg bg-slate-100 px-3 py-1.5 text-sm wrap-break-word text-slate-700">
                      {program.name}{program.archived ? " (archived)" : ""}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-slate-600">No other programs joined.</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
