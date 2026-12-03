import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { POST as archive } from "@/app/api/programs/[programId]/archive/route";
import { PATCH as reviewJoin, POST as requestJoin } from "@/app/api/programs/[programId]/join-requests/route";
import { POST as restore } from "@/app/api/programs/[programId]/restore/route";
import { GET as roster } from "@/app/api/programs/[programId]/roster.csv/route";
import { PATCH as patch } from "@/app/api/programs/[programId]/route";
import { GET as list, POST as create } from "@/app/api/programs/route";
import { requireUser } from "@/server/auth/access";
import { setSession } from "@/server/auth/session";
import { getProgram } from "@/server/programs";
import { connectDatabase, getDb, tx } from "@/server/db";
import { listProgramDirectory, listProgramJoinRequests } from "@/server/memberships";
import {
  DELETE as removeMember, GET as listMembers, POST as addMember,
} from "@/app/api/programs/[programId]/members/route";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const origin = "https://schedule.example.invalid";
const marker = "program-" + randomUUID();
const run = promisify(execFile);

function request(path: string, cookie?: string, method = "GET", body?: unknown) {
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  if (method !== "GET") headers.set("Origin", origin);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return new NextRequest(origin + path, { method, headers, body: JSON.stringify(body) });
}

function context(programId: string) {
  return { params: Promise.resolve({ programId }) };
}

describe.skipIf(!testDatabaseUrl)("Programs with PostgreSQL", () => {
  let connection: ReturnType<typeof getDb> | undefined;
  let coordinatorId: string;
  let volunteerId: string;
  let coordinatorEmail: string;
  let volunteerEmail: string;
  let coordinator: string;
  let volunteer: string;
  let newVolunteer: string;

  async function fixtureUser(role: "coordinator" | "volunteer", name: string = role) {
    const sql = getDb();
    const email = `${marker}-${randomUUID()}@example.invalid`;
    const [user] = await sql`
      INSERT INTO public.users (email, name, password_hash, role)
      VALUES (${email}, ${name}, 'test fixture', ${role}) RETURNING id
    `;
    const response = new NextResponse();
    await setSession(response, user.id);
    const cookie = response.headers.get("Set-Cookie")?.split(";")[0];
    if (!cookie) throw new Error("The fixture needs a session cookie.");
    return { id: user.id, cookie, email };
  }

  async function createFixtureProgram(suffix: string) {
    const response = await create(request("/api/programs", coordinator, "POST", {
      name: `  ${marker}-${suffix}  `,
      description: "  Original description  ",
    }));
    expect(response.status).toBe(201);
    const { program } = await response.json();
    return program;
  }

  beforeAll(async () => {
    if (!testDatabaseUrl) return;
    vi.stubEnv("DATABASE_URL", testDatabaseUrl);
    vi.stubEnv("SESSION_SECRET", "fixture-secret-for-program-tests-at-least-32-bytes");
    await run(process.execPath, ["--experimental-strip-types", "scripts/migrate.ts"], {
      env: { ...process.env, DIRECT_URL: testDatabaseUrl },
      timeout: 30_000,
    });
    connection = getDb();
    ({ id: coordinatorId, cookie: coordinator, email: coordinatorEmail } = await fixtureUser("coordinator"));
    ({ id: volunteerId, cookie: volunteer, email: volunteerEmail } = await fixtureUser("volunteer"));
    ({ cookie: newVolunteer } = await fixtureUser("volunteer"));
  }, 35_000);

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    try {
      if (connection) {
        const prefix = marker + "-%";
        await tx(async (sql) => {
          await sql`
            DELETE FROM public.signups WHERE shift_id IN (
              SELECT shifts.id FROM public.shifts AS shifts
              JOIN public.programs AS programs ON programs.id = shifts.program_id
              WHERE programs.name LIKE ${prefix}
            )
          `;
          await sql`DELETE FROM public.shifts WHERE program_id IN (SELECT id FROM public.programs WHERE name LIKE ${prefix})`;
          await sql`DELETE FROM public.program_members WHERE program_id IN (SELECT id FROM public.programs WHERE name LIKE ${prefix})`;
          await sql`DELETE FROM public.programs WHERE name LIKE ${prefix}`;
          await sql`DELETE FROM public.users WHERE email::text LIKE ${prefix}`;
        });
      }
    } finally {
      await connection?.end({ timeout: 2 });
      vi.unstubAllEnvs();
    }
  });

  test("creates, edits, archives, and restores a program while preserving its shifts and members", async () => {
    const started = new Date();
    vi.useFakeTimers({ toFake: ["Date"], now: started });
    const program = await createFixtureProgram("archive");
    expect(program).toMatchObject({
      name: marker + "-archive",
      description: "Original description",
      created_by: coordinatorId,
      created_at: started.toISOString(),
      archived_at: null,
    });
    const path = "/api/programs/" + program.id;
    const db = getDb();
    const [shift] = await db`
      INSERT INTO public.shifts (
        program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by
      )
      VALUES (${program.id}, '2030-01-01T09:00:00Z', '2030-01-01T10:00:00Z', 60, 'Fixture', 1, ${coordinatorId})
      RETURNING id
    `;
    await db`
      INSERT INTO public.program_members (program_id, user_id, added_by)
      VALUES (${program.id}, ${volunteerId}, ${coordinatorId})
    `;
    vi.setSystemTime(new Date(started.getTime() + 60_000));
    const updated = await patch(request(path, coordinator, "PATCH", { description: "Updated description" }), context(program.id));
    expect(updated.status).toBe(200);
    expect((await updated.json()).program).toMatchObject({ name: program.name, description: "Updated description" });

    const archiveTime = new Date(started.getTime() + 120_000);
    vi.setSystemTime(archiveTime);
    const archiveRequest = new NextRequest(origin + path + "/archive", {
      method: "POST",
      headers: { Origin: origin, Cookie: coordinator },
      body: "",
    });
    const archived = await archive(archiveRequest, context(program.id));
    expect(archived.status).toBe(200);
    const snapshot = (await archived.json()).program;
    expect(snapshot.archived_at).toBe(archiveTime.toISOString());
    expect(snapshot.updated_at).toBe(archiveTime.toISOString());
    const defaultList = await list(request("/api/programs", coordinator));
    expect((await defaultList.json()).items).not.toContainEqual(expect.objectContaining({ id: program.id }));
    const fullList = await list(request("/api/programs?includeArchived=true", coordinator));
    expect((await fullList.json()).items).toContainEqual(snapshot);

    vi.setSystemTime(new Date(started.getTime() + 180_000));
    const archivedAgain = await archive(request(path + "/archive", coordinator, "POST", {}), context(program.id));
    expect((await archivedAgain.json()).program).toEqual(snapshot);

    const restored = await restore(request(path + "/restore", coordinator, "POST"), context(program.id));
    expect(restored.status).toBe(200);
    const restoredProgram = (await restored.json()).program;
    expect(restoredProgram).toMatchObject({ id: program.id, archived_at: null, description: "Updated description" });
    expect(restoredProgram.updated_at).toBe(new Date(started.getTime() + 180_000).toISOString());
    vi.setSystemTime(new Date(started.getTime() + 240_000));
    const restoredAgain = await restore(request(path + "/restore", coordinator, "POST"), context(program.id));
    expect((await restoredAgain.json()).program).toEqual(restoredProgram);

    const defaultAfterRestore = await list(request("/api/programs", coordinator));
    expect((await defaultAfterRestore.json()).items).toContainEqual(restoredProgram);
    expect(await db`SELECT program_id FROM public.shifts WHERE id = ${shift.id}`).toEqual([
      { program_id: program.id },
    ]);
    expect(await db`SELECT user_id FROM public.program_members WHERE program_id = ${program.id}`).toEqual([
      { user_id: volunteerId },
    ]);
  });

  test("keeps volunteer lists in membership scope, including archived results", async () => {
    const memberProgram = await createFixtureProgram("member");
    const other = await createFixtureProgram("other");
    const db = getDb();
    await db`
      INSERT INTO public.program_members (program_id, user_id, added_by)
      VALUES (${memberProgram.id}, ${volunteerId}, ${coordinatorId})
    `;
    const initial = await list(request("/api/programs", volunteer));
    expect((await initial.json()).items).toContainEqual(memberProgram);
    const account = await requireUser(request("/api/programs", volunteer));
    expect(await getProgram(account, memberProgram.id)).toMatchObject({ id: memberProgram.id });
    await expect(getProgram(account, other.id)).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    const path = "/api/programs/" + memberProgram.id + "/archive";
    const archived = await archive(request(path, coordinator, "POST"), context(memberProgram.id));
    expect(archived.status).toBe(200);
    const defaults = await list(request("/api/programs", volunteer));
    expect((await defaults.json()).items).not.toContainEqual(expect.objectContaining({ id: memberProgram.id }));
    const expanded = await list(request("/api/programs?includeArchived=true", volunteer));
    const { items } = await expanded.json();
    expect(items).toContainEqual(expect.objectContaining({ id: memberProgram.id, archived_at: expect.any(String) }));
    expect(items).not.toContainEqual(expect.objectContaining({ id: other.id }));
    const empty = await list(request("/api/programs?includeArchived=true", newVolunteer));
    expect(await empty.json()).toEqual({ items: [] });
  });

  test("rejects unauthorized writes, unknown fields, and missing programs", async () => {
    const programId = randomUUID();
    const body = { name: marker + "-validation", description: "Fixture" };
    expect((await list(request("/api/programs"))).status).toBe(401);
    expect((await create(request("/api/programs", volunteer, "POST", body))).status).toBe(403);
    expect((await patch(request("/api/programs/" + programId, volunteer, "PATCH", body), context(programId))).status).toBe(403);
    expect((await archive(request("/api/programs/" + programId + "/archive", volunteer, "POST"), context(programId))).status).toBe(403);
    expect((await restore(request("/api/programs/" + programId + "/restore", volunteer, "POST"), context(programId))).status).toBe(403);

    const crossSite = request("/api/programs", coordinator, "POST", body);
    crossSite.headers.set("Origin", "https://other.example.invalid");
    expect((await create(crossSite)).status).toBe(403);
    expect((await create(request("/api/programs", coordinator, "POST", { ...body, created_by: volunteerId }))).status).toBe(400);
    expect((await create(request("/api/programs", coordinator, "POST", { ...body, name: " " }))).status).toBe(400);
    expect((await list(request("/api/programs?includeArchived=maybe", coordinator))).status).toBe(400);
    expect((await patch(request("/api/programs/" + programId, coordinator, "PATCH", {}), context(programId))).status).toBe(400);
    expect((await patch(request("/api/programs/" + programId, coordinator, "PATCH", body), context(programId))).status).toBe(404);
    expect((await archive(request("/api/programs/" + programId + "/archive", coordinator, "POST", { archived_at: null }), context(programId))).status).toBe(400);
    expect((await restore(request("/api/programs/missing/restore", coordinator, "POST"), context("missing"))).status).toBe(404);
  });

  test("adds members by email and keeps the member list coordinator-only", async () => {
    const program = await createFixtureProgram("members");
    const path = "/api/programs/" + program.id + "/members";
    const params = context(program.id);

    expect(await (await listMembers(request(path, coordinator), params)).json()).toEqual({ items: [] });
    expect((await listMembers(request(path), params)).status).toBe(401);
    expect((await listMembers(request(path, volunteer), params)).status).toBe(403);
    expect((await addMember(request(path, volunteer, "POST", { email: volunteerEmail }), params)).status).toBe(403);
    expect((await removeMember(request(path, volunteer, "DELETE", { userId: volunteerId }), params)).status).toBe(403);

    const crossSite = request(path, coordinator, "POST", { email: volunteerEmail });
    crossSite.headers.set("Origin", "https://other.example.invalid");
    expect((await addMember(crossSite, params)).status).toBe(403);
    expect((await addMember(request(path, coordinator, "POST", { email: coordinatorEmail }), params)).status).toBe(400);
    expect((await addMember(request(path, coordinator, "POST", { email: "missing@example.invalid" }), params)).status).toBe(404);
    expect((await addMember(request(path, coordinator, "POST", { email: volunteerEmail, role: "coordinator" }), params)).status).toBe(400);

    const add = () => addMember(request(path, coordinator, "POST", { email: "  " + volunteerEmail.toUpperCase() + "  " }), params);
    const added = await add();
    expect(added.status).toBe(201);
    const { member } = await added.json();
    expect(member).toEqual({
      user_id: volunteerId, email: volunteerEmail, name: "volunteer", added_by: coordinatorId, created_at: expect.any(String),
    });
    const duplicate = await add();
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).error.code).toBe("ALREADY_A_MEMBER");
    expect(await (await listMembers(request(path, coordinator), params)).json()).toEqual({ items: [member] });
    expect((await listMembers(request("/api/programs/missing/members", coordinator), context("missing"))).status).toBe(404);
  });

  test("lets volunteers discover programs and gives them membership only after coordinator approval", async () => {
    const applicant = await fixtureUser("volunteer", "Join Applicant");
    const program = await createFixtureProgram("join");
    const other = await createFixtureProgram("join-other");
    const path = `/api/programs/${program.id}/join-requests`;
    const params = context(program.id);
    const decision = { volunteerId: applicant.id, decision: "approve" };
    const applicantAccount = await requireUser(request(path, applicant.cookie));
    const coordinatorAccount = await requireUser(request(path, coordinator));
    expect((await addMember(request(`/api/programs/${other.id}/members`, coordinator, "POST", { email: applicant.email }), context(other.id))).status).toBe(201);
    expect((await archive(request(`/api/programs/${other.id}/archive`, coordinator, "POST"), context(other.id))).status).toBe(200);
    const directory = await listProgramDirectory(applicantAccount);
    expect(directory).toContainEqual(expect.objectContaining({ id: program.id, joined: false, request_status: null }));
    expect(directory.some(({ id }) => id === other.id)).toBe(false);

    expect((await requestJoin(request(path, undefined, "POST"), params)).status).toBe(401);
    expect((await requestJoin(request(path, coordinator, "POST"), params)).status).toBe(403);
    expect((await requestJoin(request(path, applicant.cookie, "POST"), params)).status).toBe(201);
    expect((await requestJoin(request(path, applicant.cookie, "POST"), params)).status).toBe(409);
    expect((await reviewJoin(request(path, applicant.cookie, "PATCH", decision), params)).status).toBe(403);
    await expect(listProgramJoinRequests(applicantAccount)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getProgram(applicantAccount, program.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await listProgramDirectory(applicantAccount)).toContainEqual(expect.objectContaining({ id: program.id, request_status: "pending" }));
    expect(await listProgramJoinRequests(coordinatorAccount)).toContainEqual({
      program_id: program.id,
      program_name: program.name,
      volunteer_id: applicant.id,
      volunteer_name: "Join Applicant",
      volunteer_email: applicant.email,
      other_programs: [{ id: other.id, name: other.name, archived: true }],
    });

    expect((await reviewJoin(request(path, coordinator, "PATCH", decision), params)).status).toBe(204);
    expect((await reviewJoin(request(path, coordinator, "PATCH", decision), params)).status).toBe(404);
    expect((await requestJoin(request(path, applicant.cookie, "POST"), params)).status).toBe(409);
    expect(await getProgram(applicantAccount, program.id)).toMatchObject({ id: program.id });
    expect(await listProgramDirectory(applicantAccount)).toContainEqual(expect.objectContaining({ id: program.id, joined: true, request_status: null }));
    expect((await listProgramJoinRequests(coordinatorAccount)).some(({ program_id }) => program_id === program.id)).toBe(false);
  });

  test("pauses requests for archived programs and keeps declined volunteers out of the roster", async () => {
    const program = await createFixtureProgram("decline-join");
    const path = `/api/programs/${program.id}/join-requests`;
    const params = context(program.id);
    const volunteerAccount = await requireUser(request(path, volunteer));
    const coordinatorAccount = await requireUser(request(path, coordinator));
    const decision = { volunteerId, decision: "decline" };

    expect((await requestJoin(request(path, volunteer, "POST"), params)).status).toBe(201);
    expect((await archive(request(`/api/programs/${program.id}/archive`, coordinator, "POST"), params)).status).toBe(200);
    expect((await requestJoin(request(path, newVolunteer, "POST"), params)).status).toBe(409);
    expect((await reviewJoin(request(path, coordinator, "PATCH", decision), params)).status).toBe(409);
    expect((await listProgramJoinRequests(coordinatorAccount)).some(({ program_id }) => program_id === program.id)).toBe(false);

    expect((await restore(request(`/api/programs/${program.id}/restore`, coordinator, "POST"), params)).status).toBe(200);
    expect((await reviewJoin(request(path, coordinator, "PATCH", decision), params)).status).toBe(204);
    expect(await listProgramDirectory(volunteerAccount)).toContainEqual(expect.objectContaining({ id: program.id, joined: false, request_status: "declined" }));
    await expect(getProgram(volunteerAccount, program.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const membersPath = `/api/programs/${program.id}/members`;
    expect(await (await listMembers(request(membersPath, coordinator), params)).json()).toEqual({ items: [] });
    expect((await addMember(request(membersPath, coordinator, "POST", { email: volunteerEmail }), params)).status).toBe(201);
    expect(await listProgramDirectory(volunteerAccount)).toContainEqual(expect.objectContaining({ id: program.id, joined: true, request_status: null }));
  });

  test("exports scoped roster hours and safely escapes spreadsheet cells", async () => {
    const program = await createFixtureProgram("roster");
    const other = await createFixtureProgram("roster-other");
    const signedUp = await fixtureUser("volunteer", '=Team, "North"\nDesk');
    const plus = await fixtureUser("volunteer", "+Asha");
    const minus = await fixtureUser("volunteer", "-Anil");
    const at = await fixtureUser("volunteer", "  @Maya");
    const former = await fixtureUser("volunteer", "Former member");
    const db = getDb();
    await db`
      INSERT INTO public.program_members (program_id, user_id, added_by)
      VALUES (${program.id}, ${signedUp.id}, ${coordinatorId}), (${program.id}, ${plus.id}, ${coordinatorId}),
             (${program.id}, ${minus.id}, ${coordinatorId}), (${program.id}, ${at.id}, ${coordinatorId}),
             (${other.id}, ${signedUp.id}, ${coordinatorId})
    `;

    const shiftFixtures = [
      { date: "2025-01-01", programId: program.id, status: "active", closed: true },
      { date: "2030-01-02", programId: program.id, status: "active", closed: false },
      { date: "2030-01-03", programId: program.id, status: "cancelled", closed: false },
      { date: "2030-01-04", programId: other.id, status: "active", closed: false },
    ];
    for (const { date, programId, status, closed } of shiftFixtures) {
      const start = new Date(`${date}T09:00:00Z`);
      const end = new Date(`${date}T10:01:00Z`);
      const [{ id }] = await db<{ id: string }[]>`
        INSERT INTO public.shifts (
          program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by, closed_at, closed_by
        )
        VALUES (${programId}, ${start}, ${end}, 61, 'CSV Fixture', 2, ${coordinatorId},
                ${closed ? end : null}, ${closed ? coordinatorId : null})
        RETURNING id
      `;
      await db`
        INSERT INTO public.signups (shift_id, volunteer_id, status, created_by)
        VALUES (${id}, ${signedUp.id}, ${status}, ${coordinatorId})
      `;
      if (closed) {
        await db`
          INSERT INTO public.signups (shift_id, volunteer_id, created_by)
          VALUES (${id}, ${former.id}, ${coordinatorId})
        `;
      }
    }
    await db`UPDATE public.programs SET archived_at = now() WHERE id = ${program.id}`;

    const path = "/api/programs/" + program.id + "/roster.csv";
    expect((await roster(request(path), context(program.id))).status).toBe(401);
    expect((await roster(request(path, signedUp.cookie), context(program.id))).status).toBe(403);
    expect((await roster(request(path, coordinator), context(randomUUID()))).status).toBe(404);
    expect((await roster(request(path, coordinator), context("invalid"))).status).toBe(404);

    const response = await roster(request(path, coordinator), context(program.id));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="program-roster.csv"');
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const [header, ...rows] = (await response.text()).trimEnd().split("\r\n");
    expect(header).toBe("Name,Email,Total hours");
    expect(rows.sort()).toEqual([
      `"'=Team, ""North""\nDesk","${signedUp.email}",2.03`,
      `"'+Asha","${plus.email}",0.00`,
      `"'-Anil","${minus.email}",0.00`,
      `"'  @Maya","${at.email}",0.00`,
      `"Former member","${former.email}",1.02`,
    ].sort());

    const empty = await createFixtureProgram("roster-empty");
    const emptyResponse = await roster(request(`/api/programs/${empty.id}/roster.csv`, coordinator), context(empty.id));
    expect(emptyResponse.status).toBe(200);
    expect(await emptyResponse.text()).toBe("Name,Email,Total hours\r\n");
  });

  test("blocks removal until active shifts end and preserves signup history", async () => {
    const start = new Date("2026-01-05T09:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const program = await createFixtureProgram("commitments");
    const other = await createFixtureProgram("other-commitments");
    const path = "/api/programs/" + program.id + "/members";
    const params = context(program.id);
    const added = await addMember(request(path, coordinator, "POST", { email: volunteerEmail }), params);
    expect(added.status).toBe(201);

    const db = getDb();
    async function addSignup(programId: string, hoursFromStart: number, deleted = false) {
      const startsAt = new Date(start.getTime() + hoursFromStart * 3_600_000);
      const endsAt = new Date(startsAt.getTime() + 3_600_000);
      const [shift] = await db`
        INSERT INTO public.shifts (
          program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by, deleted_at
        )
        VALUES (${programId}, ${startsAt}, ${endsAt}, 60, 'Fixture', 1, ${coordinatorId}, ${deleted ? start : null})
        RETURNING id
      `;
      const [signup] = await db<{ id: string }[]>`
        INSERT INTO public.signups (shift_id, volunteer_id, created_by)
        VALUES (${shift.id}, ${volunteerId}, ${coordinatorId}) RETURNING id
      `;
      return signup.id;
    }
    const ended = await addSignup(program.id, -1);
    const forthcoming = await addSignup(program.id, 1);
    await addSignup(other.id, 3);
    await addSignup(program.id, 4, true);

    const remove = () => removeMember(request(path, coordinator, "DELETE", { userId: volunteerId }), params);
    const blocked = await remove();
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.code).toBe("MEMBER_HAS_UPCOMING_SIGNUPS");

    await db`
      UPDATE public.signups SET status = 'cancelled', cancelled_at = ${start}, cancelled_by = ${coordinatorId}
      WHERE id = ${forthcoming}
    `;
    const ongoing = await addSignup(program.id, 0);
    vi.setSystemTime(new Date(start.getTime() + 1_800_000));
    const inProgress = await remove();
    expect(inProgress.status).toBe(409);
    expect((await inProgress.json()).error).toEqual({
      code: "MEMBER_HAS_UPCOMING_SIGNUPS",
      message: "Cancel this volunteer’s upcoming or in-progress signups in this program before removing them.",
    });

    vi.setSystemTime(new Date(start.getTime() + 3_600_000));
    const removed = await remove();
    expect(removed.status).toBe(204);
    expect(await removed.text()).toBe("");
    expect(await (await listMembers(request(path, coordinator), params)).json()).toEqual({ items: [] });
    expect((await remove()).status).toBe(404);
    const preserved = await db`
      SELECT id, status FROM public.signups WHERE id IN ${db([ended, ongoing, forthcoming])}
    `;
    expect(preserved).toEqual(expect.arrayContaining([
      { id: ended, status: "active" },
      { id: ongoing, status: "active" },
      { id: forthcoming, status: "cancelled" },
    ]));
    const csv = await roster(request(`/api/programs/${program.id}/roster.csv`, coordinator), params);
    expect(csv.status).toBe(200);
    expect(await csv.text()).toBe(`Name,Email,Total hours\r\n"volunteer","${volunteerEmail}",2.00\r\n`);
  });

  test("rechecks signups after waiting for the membership row lock", async () => {
    const program = await createFixtureProgram("race");
    const path = "/api/programs/" + program.id + "/members";
    const params = context(program.id);
    expect((await addMember(request(path, coordinator, "POST", { email: volunteerEmail }), params)).status).toBe(201);

    const startsAt = new Date(Date.now() + 3_600_000);
    const endsAt = new Date(startsAt.getTime() + 3_600_000);
    const db = getDb();
    const [shift] = await db`
      INSERT INTO public.shifts (
        program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by
      )
      VALUES (${program.id}, ${startsAt}, ${endsAt}, 60, 'Fixture', 1, ${coordinatorId}) RETURNING id
    `;
    const [{ pid }] = await db`SELECT pg_backend_pid() AS pid`;

    const otherConnection = connectDatabase("DATABASE_URL");
    let pendingRemoval: Promise<Response> | undefined;
    try {
      // Simulate the membership lock a signup transaction will take in Phase 5.
      const { removal } = await otherConnection.begin(async (sql) => {
        await sql`
          SELECT user_id FROM public.program_members
          WHERE program_id = ${program.id} AND user_id = ${volunteerId}
          FOR KEY SHARE
        `;
        await sql`
          INSERT INTO public.signups (shift_id, volunteer_id, created_by)
          VALUES (${shift.id}, ${volunteerId}, ${coordinatorId})
        `;
        const removal = removeMember(request(path, coordinator, "DELETE", { userId: volunteerId }), params);
        pendingRemoval = removal;
        await expect.poll(async () => {
          const [{ blocked }] = await sql`SELECT pg_backend_pid() = ANY(pg_blocking_pids(${pid})) AS blocked`;
          return blocked;
        }, { timeout: 2500 }).toBe(true);
        return { removal };
      });
      const response = await removal;
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe("MEMBER_HAS_UPCOMING_SIGNUPS");
    } finally {
      await pendingRemoval;
      await otherConnection.end({ timeout: 2 });
    }
  }, 12_000);
});
