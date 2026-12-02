import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, HandHeart } from "lucide-react";

import { AccountForm } from "@/components/account-controls";
import { loginHref, loginRole, pagePath, safeLoginDestination } from "@/lib/login-destination";
import { DomainError } from "@/server/errors";

type LoginProps = {
  searchParams: Promise<{ registered?: string | string[]; returnTo?: string | string[]; error?: string | string[]; role?: string | string[] }>;
};

const roleTitles = { coordinator: "Coordinator sign in", volunteer: "Volunteer sign in" };

export async function generateMetadata({ searchParams }: LoginProps): Promise<Metadata> {
  const selected = loginRole((await searchParams).role);
  return { title: `${selected ? roleTitles[selected] : "Sign in"} | Volunteer Scheduling` };
}

export default async function LoginPage({ searchParams }: LoginProps) {
  const { registered, returnTo, error, role } = await searchParams;
  const selected = loginRole(role) ?? (registered === "true" ? "volunteer" : undefined);
  const destination = safeLoginDestination(returnTo);
  const message = error === "INVALID_CREDENTIALS" || error === "RATE_LIMITED" || error === "VALIDATION" || error === "LOGIN_ROLE_MISMATCH"
    ? new DomainError(error).message
    : error === "INTERNAL_ERROR" ? "Something went wrong. Please try again." : undefined;
  const Icon = selected === "coordinator" ? ClipboardList : HandHeart;

  return (
    <>
      {selected && (
        <span className="mb-4 grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-900">
          <Icon aria-hidden="true" className="size-5" />
        </span>
      )}
      <h1 className="text-3xl font-semibold tracking-tight">{selected ? roleTitles[selected] : "Sign in"}</h1>
      {selected && (
        <p className="mt-2 text-sm text-slate-600">
          {selected === "coordinator" ? "Manage programs, volunteer rosters, and shift coverage." : "Find shifts in your programs and see your upcoming signups."}
        </p>
      )}
      {registered === "true" && (
        <p role="status" className="feedback-success mt-4">
          Account created. Sign in to continue.
        </p>
      )}
      <AccountForm key={selected ?? "shared"} mode="login" destination={destination} initialError={message} role={selected} />
      <div className="mt-6 space-y-3 text-sm">
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {selected !== "volunteer" && (
            <Link href={loginHref(destination, { role: "volunteer" })} className="control-focus rounded-sm font-semibold text-emerald-800 underline underline-offset-4">Volunteer sign in</Link>
          )}
          {selected !== "coordinator" && (
            <Link href={loginHref(destination, { role: "coordinator" })} className="control-focus rounded-sm font-semibold text-emerald-800 underline underline-offset-4">Coordinator sign in</Link>
          )}
        </div>
        {selected !== "coordinator" && (
          <p className="text-slate-600">
            New here?{" "}
            <Link href={pagePath("/register", { returnTo: destination })} className="control-focus rounded-sm font-semibold text-emerald-800 underline underline-offset-4">Create a volunteer account</Link>
          </p>
        )}
      </div>
    </>
  );
}
