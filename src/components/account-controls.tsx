"use client";

import { LogOut } from "lucide-react";
import { type FormEvent, useState } from "react";

import { accountDestination } from "@/lib/account-destination";
import type { Role } from "@/server/auth/access";

type Action = "login" | "register" | "logout";
type Field = "name" | "email" | "password";
type Failure = { message: string; fields?: Partial<Record<Field, string[]>> };
type Result = { user?: { role: Role }; error?: Failure };

function useAccountAction(action: Action) {
  const [error, setError] = useState<Failure>();
  const [busy, setBusy] = useState(false);

  async function submit(input?: Record<string, FormDataEntryValue>) {
    setError(undefined);
    setBusy(true);
    try {
      const response = await fetch(`/api/auth/${action}`, {
        method: "POST",
        ...(input && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }),
      });
      const result: Result | null = await response.json().catch(() => null);
      if (response.ok) {
        if (action === "register") {
          window.location.replace("/login?registered=true");
          return;
        }
        if (action === "logout") {
          window.location.replace("/login");
          return;
        }
        const role = result?.user?.role;
        if (role === "volunteer" || role === "coordinator") {
          window.location.replace(accountDestination(role));
          return;
        }
      }
      setError(result?.error ?? { message: "Something went wrong. Please try again." });
    } catch {
      setError({ message: "Couldn’t reach the server. Please try again." });
    }
    setBusy(false);
  }

  return { submit, error, busy };
}

const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 aria-invalid:border-red-600";

export function AccountForm({ mode }: { mode: "login" | "register" }) {
  const { submit, error, busy } = useAccountAction(mode);
  const register = mode === "register";
  const fields = [
    ...(register ? [{ name: "name" as const, label: "Full name", type: "text", autoComplete: "name", maxLength: 100 }] : []),
    { name: "email" as const, label: "Email", type: "email", autoComplete: register ? "email" : "username", maxLength: 254 },
    { name: "password" as const, label: "Password", type: "password", autoComplete: register ? "new-password" : "current-password", minLength: register ? 8 : undefined },
  ];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    void submit(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <form action={`/api/auth/${mode}`} method="post" onSubmit={handleSubmit} className="mt-7 space-y-5">
      {fields.map(({ name, label, ...input }) => {
        const id = `account-${name}`;
        const message = error?.fields?.[name]?.[0];
        const help = !message && register && name === "password" ? "Use at least 8 characters." : undefined;
        return (
          <div key={name} className="space-y-2">
            <label htmlFor={id} className="block text-sm font-medium text-slate-800">{label}</label>
            <input
              {...input}
              id={id}
              name={name}
              aria-invalid={Boolean(message)}
              aria-describedby={message || help ? `${id}-help` : undefined}
              required
              className={inputClass}
            />
            {(message || help) && (
              <p id={`${id}-help`} className={`text-sm ${message ? "text-red-700" : "text-slate-600"}`}>
                {message || help}
              </p>
            )}
          </div>
        );
      })}
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error.message}</p>}
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 w-full rounded-lg bg-emerald-800 px-4 py-2.5 text-base font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60"
      >
        {register ? (busy ? "Creating account…" : "Create account") : (busy ? "Signing in…" : "Sign in")}
      </button>
    </form>
  );
}

export function SignOutButton() {
  const { submit, error, busy } = useAccountAction("logout");
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        disabled={busy}
        onClick={() => void submit()}
        className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium whitespace-nowrap text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-60"
      >
        <LogOut aria-hidden="true" className="size-4" />
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && <p role="alert" className="mt-2 max-w-44 text-sm text-red-700">{error.message}</p>}
    </div>
  );
}
