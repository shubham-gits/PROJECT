import { compare } from "bcryptjs";
import { z } from "zod";

import { now } from "../clock.ts";
import { tx } from "../db.ts";
import { DomainError } from "../errors.ts";
import type { Account } from "./access.ts";
import { loginInput } from "./credentials.ts";

const failureLimit = 5;
const windowMs = 15 * 60 * 1000;
// Equalize the bcrypt work for existing and unrecognized emails.
const dummyHash = "$2b$12$2RtfTPoJiw/ghmSZ2ueS9Os66v/w/9p7AfmsNLXtQ.6gljUbqqEPO";

type LoginResult = { user: Account } | { error: "INVALID_CREDENTIALS" | "RATE_LIMITED" };

export async function login(input: unknown): Promise<Account> {
  const credentials = loginInput.safeParse(input);
  if (!credentials.success) {
    throw new DomainError("VALIDATION", undefined, z.flattenError(credentials.error).fieldErrors);
  }

  const { email, password } = credentials.data;
  const result = await tx<LoginResult>(async (sql) => {
    await sql`SET LOCAL lock_timeout = '5s'`;
    await sql`SET LOCAL statement_timeout = '10s'`;
    const attemptedAt = now();
    const expiresBefore = new Date(attemptedAt.getTime() - windowMs);
    // Keep the counter locked through verification so concurrent requests share the limit.
    const [attempt] = await sql<{ failures: number }[]>`
      INSERT INTO public.login_attempts AS attempts (email, window_started_at)
      VALUES (${email}, ${attemptedAt})
      ON CONFLICT (email) DO UPDATE
      SET failures = CASE
            WHEN attempts.window_started_at <= ${expiresBefore} THEN 0
            ELSE attempts.failures
          END,
          window_started_at = CASE
            WHEN attempts.window_started_at <= ${expiresBefore} THEN EXCLUDED.window_started_at
            ELSE attempts.window_started_at
          END
      RETURNING failures
    `;
    if (attempt.failures >= failureLimit) return { error: "RATE_LIMITED" };

    const [account] = await sql<(Account & { password_hash: string })[]>`
      SELECT id, email, name, role, password_hash FROM public.users WHERE email = ${email}
    `;
    const matched = await compare(password, account?.password_hash ?? dummyHash);
    if (!matched || !account) {
      await sql`UPDATE public.login_attempts SET failures = failures + 1 WHERE email = ${email}`;
      return { error: "INVALID_CREDENTIALS" };
    }

    await sql`DELETE FROM public.login_attempts WHERE email = ${email}`;
    return { user: { id: account.id, email: account.email, name: account.name, role: account.role } };
  });

  if ("error" in result) throw new DomainError(result.error);
  return result.user;
}
