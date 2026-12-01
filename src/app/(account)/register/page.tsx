import type { Metadata } from "next";
import Link from "next/link";

import { AccountForm } from "@/components/account-controls";

export const metadata: Metadata = { title: "Register | Volunteer Scheduling" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Create a volunteer account</h1>
      <AccountForm mode="register" />
      <p className="mt-6 text-base text-slate-600">
        Already registered?{" "}
        <Link href="/login" className="rounded-sm font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-emerald-800">
          Sign in
        </Link>
      </p>
    </>
  );
}
