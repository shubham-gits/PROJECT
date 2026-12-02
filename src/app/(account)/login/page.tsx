import type { Metadata } from "next";
import Link from "next/link";

import { AccountForm } from "@/components/account-controls";
import { pagePath, safeLoginDestination } from "@/lib/login-destination";
import { DomainError } from "@/server/errors";

export const metadata: Metadata = { title: "Sign in | Volunteer Scheduling" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ registered?: string | string[]; returnTo?: string | string[]; error?: string | string[] }>;
}) {
  const { registered, returnTo, error } = await searchParams;
  const destination = safeLoginDestination(returnTo);
  const message = error === "INVALID_CREDENTIALS" || error === "RATE_LIMITED" || error === "VALIDATION"
    ? new DomainError(error).message
    : error === "INTERNAL_ERROR" ? "Something went wrong. Please try again." : undefined;

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      {registered === "true" && (
        <p role="status" className="feedback-success mt-4">
          Account created. Sign in to continue.
        </p>
      )}
      <AccountForm mode="login" destination={destination} initialError={message} />
      <p className="mt-6 text-base text-slate-600">
        New here?{" "}
        <Link href={pagePath("/register", { returnTo: destination })} className="control-focus rounded-sm font-semibold text-emerald-800 underline underline-offset-4">
          Create a volunteer account
        </Link>
      </p>
    </>
  );
}
