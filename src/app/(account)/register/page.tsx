import type { Metadata } from "next";
import Link from "next/link";

import { AccountForm } from "@/components/account-controls";
import { loginHref, safeLoginDestination } from "@/lib/login-destination";

export const metadata: Metadata = { title: "Register | Volunteer Scheduling" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const destination = safeLoginDestination((await searchParams).returnTo);
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Create a volunteer account</h1>
      <p className="mt-2 text-sm text-slate-600">A coordinator can add you to programs after you create your account.</p>
      <AccountForm mode="register" destination={destination} />
      <p className="mt-6 text-base text-slate-600">
        Already registered?{" "}
        <Link href={loginHref(destination, { role: "volunteer" })} className="control-focus rounded-sm font-semibold text-emerald-800 underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </>
  );
}
