import type { NextRequest } from "next/server";
import { z } from "zod";

import { getDb } from "../db.ts";
import { DomainError } from "../errors.ts";
import { readSessionUserId, sessionCookie } from "./session.ts";

export type Role = "coordinator" | "volunteer";

export type Account = {
  id: string;
  email: string;
  name: string;
  role: Role;
};

const programIdInput = z.uuid();

export async function getSessionUser(token?: string): Promise<Account | undefined> {
  const userId = await readSessionUserId(token);
  if (!userId) return;
  const sql = getDb();
  const [account] = await sql<Account[]>`
    SELECT id, email, name, role FROM public.users WHERE id = ${userId}
  `;
  return account;
}

export async function requireUser(request: NextRequest): Promise<Account> {
  const account = await getSessionUser(request.cookies.get(sessionCookie)?.value);
  if (!account) throw new DomainError("UNAUTHENTICATED");
  return account;
}

export function requireRole(user: Account, role: Role): void {
  if (user.role !== role) throw new DomainError("FORBIDDEN");
}

export async function requireCoordinator(request: NextRequest): Promise<Account> {
  const user = await requireUser(request);
  requireRole(user, "coordinator");
  return user;
}

export async function visibleProgramIds(user: Account): Promise<string[]> {
  const sql = getDb();
  const rows = user.role === "coordinator"
    ? await sql<{ id: string }[]>`SELECT id FROM public.programs`
    : await sql<{ id: string }[]>`
        SELECT program_id AS id FROM public.program_members WHERE user_id = ${user.id}
      `;
  return rows.map(({ id }) => id);
}

export async function requireVisibleProgram(user: Account, programId: string): Promise<void> {
  const id = programIdInput.safeParse(programId);
  if (!id.success || !(await visibleProgramIds(user)).includes(id.data.toLowerCase())) {
    throw new DomainError("NOT_FOUND");
  }
}

export function requireSameOrigin(request: Request): void {
  const url = new URL(request.url);
  // Next.js can construct request.url with the bind address instead of the incoming host.
  const host = request.headers.get("host") ?? url.host;
  const expectedOrigin = URL.parse(`${url.protocol}//${host}`)?.origin;
  if (!expectedOrigin || request.headers.get("origin") !== expectedOrigin) {
    throw new DomainError("FORBIDDEN");
  }
}
