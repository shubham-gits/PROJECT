import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { decodeJwt } from "jose";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { POST as signIn } from "@/app/api/auth/login/route";
import { POST as signOut } from "@/app/api/auth/logout/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as getMe } from "@/app/api/me/route";
import { requireRole, requireUser, requireVisibleProgram, visibleProgramIds } from "@/server/auth/access";
import { apiResponse } from "@/server/http";
import { registerVolunteer } from "@/server/auth/register";
import { sessionCookie } from "@/server/auth/session";
import { getDb, tx } from "@/server/db";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const origin = "https://schedule.example.invalid";
const marker = "auth-" + randomUUID();
const password = "integration-fixture-password";
const run = promisify(execFile);

function writeRequest(path: string, body: unknown, requestOrigin: string | null = origin) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (requestOrigin !== null) headers.set("Origin", requestOrigin);
  return new Request(origin + path, { method: "POST", headers, body: JSON.stringify(body) });
}

function meRequest(cookie?: string) {
  return new NextRequest(origin + "/api/me", {
    headers: cookie ? { Cookie: cookie } : undefined,
  });
}

function cookieFrom(response: Response): string {
  const header = response.headers.get("Set-Cookie");
  if (!header) throw new Error("Login did not issue a cookie.");
  return header.split(";")[0];
}

function email(suffix: string) {
  return `${marker}-${suffix}@example.invalid`;
}

function loginRequest(address: string, suppliedPassword: string) {
  return writeRequest("/api/auth/login", { email: address, password: suppliedPassword });
}

describe.skipIf(!testDatabaseUrl)("Authentication with PostgreSQL", () => {
  let testConnection: ReturnType<typeof getDb> | undefined;

  beforeAll(async () => {
    if (!testDatabaseUrl) return;
    vi.stubEnv("DATABASE_URL", testDatabaseUrl);
    vi.stubEnv("SESSION_SECRET", "fixture-secret-for-auth-tests-at-least-32-bytes");
    await run(process.execPath, ["--experimental-strip-types", "scripts/migrate.ts"], {
      env: { ...process.env, DIRECT_URL: testDatabaseUrl },
      timeout: 30_000,
    });
    testConnection = getDb();
  }, 35_000);

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    try {
      if (testConnection) {
        const pattern = marker + "-%";
        await tx(async (sql) => {
          await sql`DELETE FROM public.login_attempts WHERE email::text LIKE ${pattern}`;
          await sql`
            DELETE FROM public.program_members
            WHERE program_id IN (SELECT id FROM public.programs WHERE name LIKE ${pattern})
          `;
          await sql`DELETE FROM public.programs WHERE name LIKE ${pattern}`;
          await sql`DELETE FROM public.users WHERE email::text LIKE ${pattern}`;
        });
      }
    } finally {
      await testConnection?.end({ timeout: 2 });
      vi.unstubAllEnvs();
    }
  });

  test("registers, signs in, reads the profile, and clears the cookie on logout", async () => {
    const address = email("lifecycle");
    const registration = await register(writeRequest("/api/auth/register", { email: address, name: "Volunteer", password }));
    expect(registration.status).toBe(201);
    const { user } = await registration.json();
    expect(user).toEqual({ id: expect.any(String), email: address, name: "Volunteer", role: "volunteer" });

    const login = await signIn(loginRequest(address, password));
    expect(login.status).toBe(200);
    expect(await login.json()).toEqual({ user });
    expect(login.headers.get("Cache-Control")).toBe("no-store");
    const setCookie = login.headers.get("Set-Cookie");
    expect(setCookie).toMatch(/; Secure/i);
    expect(setCookie).toMatch(/; HttpOnly/i);
    expect(setCookie).toMatch(/; SameSite=Lax/i);
    expect(setCookie).toMatch(/; Path=\//i);
    const cookie = cookieFrom(login);
    expect(cookie.startsWith(sessionCookie + "=")).toBe(true);
    expect(decodeJwt(cookie.slice(sessionCookie.length + 1))).toEqual({ sub: user.id, exp: expect.any(Number) });

    const profile = await getMe(meRequest(cookie));
    expect(profile.status).toBe(200);
    expect(await profile.json()).toEqual({ user });
    const logout = await signOut(writeRequest("/api/auth/logout", null));
    expect(logout.status).toBe(204);
    expect(logout.headers.get("Set-Cookie")).toMatch(/Max-Age=0/i);
    expect((await getMe(meRequest())).status).toBe(401);
    expect((await getMe(meRequest(sessionCookie + "=invalid"))).status).toBe(401);

    vi.useFakeTimers({ toFake: ["Date"], now: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000) });
    expect((await getMe(meRequest(cookie))).status).toBe(401);
  }, 20_000);

  test("returns the same result for a bad password and an unknown email", async () => {
    const address = email("known");
    await registerVolunteer({ email: address, name: "Volunteer", password });
    const wrongPassword = await signIn(loginRequest(address, "wrong"));
    const unknownEmail = await signIn(loginRequest(email("missing"), "wrong"));
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    const expected = { error: { code: "INVALID_CREDENTIALS", message: "The email or password is incorrect." } };
    expect(await wrongPassword.json()).toEqual(expected);
    expect(await unknownEmail.json()).toEqual(expected);
  }, 20_000);

  test("accepts native sign-in, preserves the destination, and shares the session and failure rules", async () => {
    const address = email("native");
    const user = await registerVolunteer({ email: address, name: "Volunteer", password });
    const destination = "/shifts?q=Food+Pantry&page=2";
    const query = new URLSearchParams({ returnTo: destination });
    const form = (supplied: string, requestOrigin = origin) => new Request(`${origin}/api/auth/login?${query}`, {
      method: "POST",
      headers: { Origin: requestOrigin },
      body: new URLSearchParams({ email: address, password: supplied }),
    });

    expect((await signIn(form(password, "https://other.example.invalid"))).status).toBe(403);
    const denied = await signIn(form("wrong"));
    const complaint = new URL(denied.headers.get("Location") ?? "", origin);
    expect(denied.status).toBe(303);
    expect(denied.headers.has("Set-Cookie")).toBe(false);
    expect(complaint.pathname).toBe("/login");
    expect(complaint.searchParams.get("error")).toBe("INVALID_CREDENTIALS");
    expect(complaint.searchParams.get("returnTo")).toBe(destination);
    expect(complaint.searchParams.has("email")).toBe(false);

    const authenticated = await signIn(form(password));
    expect(authenticated.status).toBe(303);
    expect(authenticated.headers.get("Location")).toBe(destination);
    expect(await (await getMe(meRequest(cookieFrom(authenticated)))).json()).toEqual({ user });
  });

  test("limits five failures across email casing and resets after fifteen minutes", async () => {
    const address = email("limit");
    await registerVolunteer({ email: address, name: "Volunteer", password });
    const started = new Date("2026-01-05T00:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: started });

    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await signIn(loginRequest(attempt % 2 === 0 ? address : address.toUpperCase(), "wrong"));
      expect(response.status).toBe(401);
    }
    vi.setSystemTime(new Date(started.getTime() + 15 * 60 * 1000 - 1));
    const limited = await signIn(loginRequest(address.toUpperCase(), password));
    expect(limited.status).toBe(429);
    expect((await limited.json()).error).toEqual({
      code: "RATE_LIMITED",
      message: "Too many sign-in attempts. Wait up to 15 minutes and try again.",
    });
    vi.setSystemTime(new Date(started.getTime() + 15 * 60 * 1000));
    expect((await signIn(loginRequest(address, password))).status).toBe(200);
    const [remaining] = await getDb()`SELECT count(*)::int AS count FROM public.login_attempts WHERE email = ${address}`;
    expect(remaining.count).toBe(0);
  }, 30_000);

  test("uses the stored role for role-specific JSON and native sign-in", async () => {
    const address = email("role-portal");
    const volunteer = await registerVolunteer({ email: address, name: "Volunteer", password });
    const credentials = { email: address, password };
    const mismatch = await signIn(writeRequest("/api/auth/login?role=coordinator", credentials));
    expect(mismatch.status).toBe(401);
    expect(mismatch.headers.has("Set-Cookie")).toBe(false);
    expect((await mismatch.json()).error.code).toBe("LOGIN_ROLE_MISMATCH");

    const destination = "/shifts?q=Pantry";
    const search = new URLSearchParams({ role: "coordinator", returnTo: destination });
    const form = () => new Request(`${origin}/api/auth/login?${search}`, {
      method: "POST", headers: { Origin: origin }, body: new URLSearchParams(credentials),
    });
    const native = await signIn(form());
    const retry = new URL(native.headers.get("Location") ?? "", origin);
    expect(native.status).toBe(303);
    expect(native.headers.has("Set-Cookie")).toBe(false);
    expect(retry.pathname).toBe("/login");
    expect(retry.searchParams.get("role")).toBe("coordinator");
    expect(retry.searchParams.get("returnTo")).toBe(destination);
    expect(retry.searchParams.get("error")).toBe("LOGIN_ROLE_MISMATCH");

    search.set("role", "volunteer");
    const signedIn = await signIn(form());
    expect(signedIn.headers.get("Location")).toBe(destination);
    expect(await (await getMe(meRequest(cookieFrom(signedIn)))).json()).toEqual({ user: volunteer });
  });

  test("rejects a cross-site or missing origin on every auth write", async () => {
    for (const [path, route] of [
      ["/api/auth/register", register],
      ["/api/auth/login", signIn],
      ["/api/auth/logout", signOut],
    ] as const) {
      expect((await route(writeRequest(path, {}, "https://other.example.invalid"))).status).toBe(403);
      expect((await route(writeRequest(path, {}, null))).status).toBe(403);
    }
    expect((await register(new Request(origin + "/api/auth/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: "{",
    }))).status).toBe(400);
  });

  test("reads the current role and guards coordinator and program access", async () => {
    const address = email("access");
    const volunteer = await registerVolunteer({ email: address, name: "Volunteer", password });
    const session = cookieFrom(await signIn(loginRequest(address, password)));
    const request = meRequest(session);
    const db = getDb();

    const [actor] = await db`
      INSERT INTO public.users (email, name, password_hash, role)
      VALUES (${email("coordinator")}, 'Coordinator Fixture', 'fixture', 'coordinator')
      RETURNING id
    `;
    const [visible] = await db`
      INSERT INTO public.programs (name, description, created_by)
      VALUES (${marker + "-visible"}, 'Fixture', ${actor.id}) RETURNING id
    `;
    const [hidden] = await db`
      INSERT INTO public.programs (name, description, created_by)
      VALUES (${marker + "-hidden"}, 'Fixture', ${actor.id}) RETURNING id
    `;
    await db`
      INSERT INTO public.program_members (program_id, user_id, added_by)
      VALUES (${visible.id}, ${volunteer.id}, ${actor.id})
    `;

    const coordinatorOnly = () => apiResponse(request, async () => {
      requireRole(await requireUser(request), "coordinator");
      return new Response(null, { status: 204 });
    });
    const scopedProgram = (id: string) => apiResponse(request, async () => {
      await requireVisibleProgram(await requireUser(request), id);
      return new Response(null, { status: 204 });
    });

    expect((await coordinatorOnly()).status).toBe(403);
    expect(await visibleProgramIds(await requireUser(request))).toEqual([visible.id]);
    expect((await scopedProgram(visible.id)).status).toBe(204);
    expect((await scopedProgram(hidden.id)).status).toBe(404);
    expect((await scopedProgram(randomUUID())).status).toBe(404);

    await db`UPDATE public.users SET role = 'coordinator' WHERE id = ${volunteer.id}`;
    expect((await coordinatorOnly()).status).toBe(204);
    expect((await scopedProgram(hidden.id)).status).toBe(204);
    await db`UPDATE public.users SET role = 'volunteer' WHERE id = ${volunteer.id}`;
    expect((await coordinatorOnly()).status).toBe(403);
  }, 20_000);
});
