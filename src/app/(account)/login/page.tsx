import type { Metadata } from "next";
import Link from "next/link";

import { AccountForm } from "@/components/account-controls";

export const metadata: Metadata = { title: "Sign in | Volunteer Scheduling" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ registered?: string | string[] }>;
}) {
  const registered = (await searchParams).registered === "true";

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      {registered && (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-900">
          Account created. Sign in to continue.
        </p>
      )}
      <AccountForm mode="login" />
      <p className="mt-6 text-base text-slate-600">
        New here?{" "}
        <Link href="/register" className="rounded-sm font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-emerald-800">
          Create a volunteer account
        </Link>
      </p>
    </>
  );
}
