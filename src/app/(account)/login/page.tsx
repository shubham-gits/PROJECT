import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardList, HandHeart } from "lucide-react";

import { AccountForm } from "@/components/account-controls";
import { NavigationPending } from "@/components/navigation-pending";
import { loginHref, loginRole, pagePath, safeLoginDestination } from "@/lib/login-destination";
import { DomainError } from "@/server/errors";

type LoginProps = {
  searchParams: Promise<{ registered?: string | string[]; returnTo?: string | string[]; error?: string | string[]; role?: string | string[] }>;
};

const roles = {
  volunteer: {
    title: "Volunteer sign in",
    description: "Find shifts and manage your signups.",
    Icon: HandHeart,
  },
  coordinator: {
    title: "Coordinator sign in",
    description: "Manage programs, shifts, and volunteer rosters.",
    Icon: ClipboardList,
  },
};

export async function generateMetadata({ searchParams }: LoginProps): Promise<Metadata> {
  const { role, registered } = await searchParams;
  const selected = loginRole(role) ?? (registered === "true" ? "volunteer" : undefined);
  return { title: `${selected ? roles[selected].title : "Sign in"} | Volunteer Scheduling` };
}

export default async function LoginPage({ searchParams }: LoginProps) {
  const { registered, returnTo, error, role } = await searchParams;
  const selected = loginRole(role) ?? (registered === "true" ? "volunteer" : undefined);
  const destination = safeLoginDestination(returnTo);
  const message = error === "INVALID_CREDENTIALS" || error === "RATE_LIMITED" || error === "VALIDATION" || error === "LOGIN_ROLE_MISMATCH"
    ? new DomainError(error).message
    : error === "INTERNAL_ERROR" ? "Something went wrong. Please try again." : undefined;
  const entry = selected ? roles[selected] : undefined;
  const alternate = selected === "volunteer" ? "coordinator" : "volunteer";

  return (
    <>
      {entry && (
        <span className="mb-4 grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-900">
          <entry.Icon aria-hidden="true" className="size-5" />
        </span>
      )}
      <h1 className="text-3xl font-semibold tracking-tight">{entry?.title ?? "Sign in"}</h1>
      {entry ? (
        <>
          <p className="mt-2 text-sm text-slate-600">{entry.description}</p>
          {registered === "true" && (
            <p role="status" className="feedback-success mt-4">Account created. Sign in to continue.</p>
          )}
          <AccountForm key={selected} mode="login" destination={destination} initialError={message} role={selected} />
          <Link href={loginHref(destination, { role: alternate })} className="control-focus mt-6 inline-block rounded-sm text-sm font-semibold text-emerald-800 underline underline-offset-4">
            {roles[alternate].title}
          </Link>
        </>
      ) : (
        <>
          {message && <p role="alert" className="feedback-error mt-4">{message}</p>}
          <nav aria-label="Sign-in roles" className="mt-6 grid gap-3">
            {Object.entries(roles).map(([role, { title, description, Icon }]) => (
              <Link key={role} href={loginHref(destination, { role })} aria-labelledby={`sign-in-${role}`}
                className="control-focus relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-slate-200 px-3 py-3 hover:border-emerald-300 hover:bg-emerald-50/50 sm:px-4">
                <span className="grid size-10 place-items-center rounded-lg bg-emerald-50 text-emerald-900">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span>
                  <span id={`sign-in-${role}`} className="block font-semibold text-emerald-950">{title}</span>
                  <span className="mt-1 block text-sm text-slate-600">{description}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 text-emerald-800" />
                <NavigationPending />
              </Link>
            ))}
          </nav>
        </>
      )}
      {selected !== "coordinator" && (
        <p className={`${entry ? "mt-3" : "mt-6"} text-sm text-slate-600`}>
          New here?{" "}
          <Link href={pagePath("/register", { returnTo: destination })} className="control-focus rounded-sm font-semibold text-emerald-800 underline underline-offset-4">Create a volunteer account</Link>
        </p>
      )}
    </>
  );
}
