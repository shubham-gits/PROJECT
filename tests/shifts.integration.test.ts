import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { POST as postAlertDismissal } from "@/app/api/alerts/[shiftId]/dismiss/route";
import { POST as postAlertsRead } from "@/app/api/alerts/read/route";
import { GET as getAlerts } from "@/app/api/alerts/route";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { GET as getShiftCalendar } from "@/app/api/shifts/[shiftId]/calendar/route";
import { DELETE as deleteWaitlist, POST as postWaitlist } from "@/app/api/shifts/[shiftId]/waitlist/route";
import { getActivityAlerts } from "@/server/activity-alerts";
import { countAlerts } from "@/server/alerts";
import type { Account } from "@/server/auth/access";
import { getDashboardActivity, getVolunteerDashboardShifts } from "@/server/dashboard";
import { setSession } from "@/server/auth/session";
import { connectDatabase, getDb } from "@/server/db";
import { addMember, removeMember, requestProgramMembership, reviewProgramJoinRequest } from "@/server/memberships";
import { createProgram, setProgramArchived } from "@/server/programs";
import { generateSchedule } from "@/server/recurring-schedule";
import { discoverShifts } from "@/server/shift-discovery";
import { addShiftNote, closeShift, createShift, deleteShift, getShiftDetails, updateShift } from "@/server/shifts";
import { cancelSignup, createSignup } from "@/server/signups";
import { getVolunteerWaitlist, joinWaitlist } from "@/server/waitlist";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const run = promisify(execFile);
const alertOrigin = "https://schedule.example.invalid";

async function sessionRequest(path: string, actor?: Account, init?: Pick<RequestInit, "method" | "headers" | "body">) {
  const headers = new Headers(init?.headers);
  if (actor) {
    const session = new NextResponse();
    await setSession(session, actor.id);
    headers.set("Cookie", session.headers.get("Set-Cookie")?.split(";")[0] ?? "");
  }
  return new NextRequest(alertOrigin + path, { ...init, headers });
}

describe.skipIf(!testDatabaseUrl)("Shift management with PostgreSQL", () => {
  const databaseName = "shifts_" + randomUUID().replaceAll("-", "");
  let parent: postgres.Sql | undefined;
  let databaseCreated = false;
  let db: postgres.Sql | undefined;
  let coordinator: Account;
  let volunteer: Account;

  beforeAll(async () => {
    if (!testDatabaseUrl) return;
    // Use a separate disposable database so append-only events need no special cleanup.
    parent = postgres(testDatabaseUrl, { max: 1 });
    await parent`CREATE DATABASE ${parent(databaseName)}`;
    databaseCreated = true;
    const url = new URL(testDatabaseUrl);
    url.pathname = "/" + databaseName;
    vi.stubEnv("DATABASE_URL", url.href);
    vi.stubEnv("ORG_TIMEZONE", "Asia/Kolkata");
    vi.stubEnv("SESSION_SECRET", "fixture-secret-for-shift-tests-at-least-32-bytes");
    await run(process.execPath, ["--experimental-strip-types", "scripts/migrate.ts"], {
      env: { ...process.env, DIRECT_URL: url.href },
      timeout: 30_000,
    });

    db = getDb();
    [coordinator] = await db<Account[]>`
      INSERT INTO public.users (email, name, password_hash, role)
      VALUES ('coordinator@example.invalid', 'Coordinator', 'test fixture', 'coordinator')
      RETURNING id, email, name, role
    `;
    volunteer = await addVolunteer("volunteer");
  }, 35_000);

  afterEach(() => vi.useRealTimers());

  afterAll(async () => {
    try {
      await db?.end({ timeout: 2 });
      if (parent && databaseCreated) await parent`DROP DATABASE ${parent(databaseName)}`;
    } finally {
      await parent?.end({ timeout: 2 });
      vi.unstubAllEnvs();
    }
  });

  async function addVolunteer(name: string): Promise<Account> {
    const sql = getDb();
    const [account] = await sql<Account[]>`
      INSERT INTO public.users (email, name, password_hash, role)
      VALUES (${name + "@example.invalid"}, ${name}, 'test fixture', 'volunteer')
      RETURNING id, email, name, role
    `;
    return account;
  }

  async function addProgramMembers(programId: string, ...members: Account[]) {
    const sql = getDb();
    await sql`
      INSERT INTO public.program_members ${sql(members.map(({ id }) => ({
        program_id: programId, user_id: id, added_by: coordinator.id,
      })))}
    `;
  }

  async function addEmptyShift(name: string, startsAt: Date, headcount = 1) {
    const sql = getDb();
    const [program] = await sql<{ id: string }[]>`
      INSERT INTO public.programs (name, description, created_by)
      VALUES (${name}, 'Fixture', ${coordinator.id}) RETURNING id
    `;
    return addProgramShift(program.id, startsAt, headcount);
  }

  async function addProgramShift(programId: string, startsAt: Date, headcount = 1) {
    const sql = getDb();
    const [shift] = await sql<{ id: string; program_id: string }[]>`
      INSERT INTO public.shifts (program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by)
      VALUES (${programId}, ${startsAt}, ${startsAt}::timestamptz + interval '1 hour', 60, 'Fixture', ${headcount}, ${coordinator.id})
      RETURNING id, program_id
    `;
    return shift;
  }

  async function addShift(name: string, startsAt: Date) {
    const shift = await addEmptyShift(name, startsAt);
    const sql = getDb();
    await sql`
      INSERT INTO public.signups (shift_id, volunteer_id, created_by)
      VALUES (${shift.id}, ${volunteer.id}, ${coordinator.id})
    `;
    return shift.id;
  }

  test("records a headcount-driven state change and resets that shift's dismissal through local day three", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T20:00:00Z") });
    const dayThree = await addShift("Day three", new Date("2026-12-04T17:45:00Z"));
    const dayFour = await addShift("Day four", new Date("2026-12-05T17:45:00Z"));
    const sql = getDb();
    await sql`
      INSERT INTO public.alert_dismissals (shift_id, dismissed_by)
      VALUES (${dayThree}, ${coordinator.id}), (${dayFour}, ${coordinator.id})
    `;
    await updateShift(coordinator, dayThree, { requiredHeadcount: 2 });
    await updateShift(coordinator, dayFour, { requiredHeadcount: 2 });
    expect(await sql`SELECT shift_id FROM public.alert_dismissals`).toEqual([{ shift_id: dayFour }]);
    expect(await sql`
      SELECT type, from_state, to_state, actor_id FROM public.shift_events
      WHERE shift_id = ${dayThree} ORDER BY type DESC
    `).toEqual([
      { type: "updated", from_state: null, to_state: null, actor_id: coordinator.id },
      { type: "state_changed", from_state: "filled", to_state: "partial", actor_id: coordinator.id },
    ]);
  });

  test("rolls a conflicting duration change back and allows a shared boundary across programs", async () => {
    const first = await addShift("Morning", new Date("2027-02-01T08:00:00Z"));
    await addShift("Afternoon", new Date("2027-02-01T09:30:00Z"));
    await expect(updateShift(coordinator, first, { durationMinutes: 91 })).rejects.toMatchObject({ code: "OVERLAP" });
    const sql = getDb();
    expect(await sql`SELECT duration_minutes FROM public.shifts WHERE id = ${first}`).toEqual([{ duration_minutes: 60 }]);
    expect(await sql`SELECT id FROM public.shift_events WHERE shift_id = ${first}`).toHaveLength(0);
    await updateShift(coordinator, first, { durationMinutes: 90 });
    expect(await sql`SELECT upper(during) AS signup_end FROM public.signups WHERE shift_id = ${first}`).toEqual([
      { signup_end: new Date("2027-02-01T09:30:00Z") },
    ]);
    expect(await sql`SELECT type FROM public.shift_events WHERE shift_id = ${first}`).toEqual([{ type: "updated" }]);
  });

  test("enforces the duration, headcount, and computed end-time constraints", async () => {
    const shift = await addShift("Constraints", new Date("2027-02-02T08:00:00Z"));
    const sql = getDb();
    await expect(sql`
      UPDATE public.shifts SET duration_minutes = 0, ends_at = starts_at WHERE id = ${shift}
    `).rejects.toMatchObject({ code: "23514", constraint_name: "shifts_duration_positive" });
    await expect(sql`
      UPDATE public.shifts SET required_headcount = 0 WHERE id = ${shift}
    `).rejects.toMatchObject({ code: "23514", constraint_name: "shifts_headcount_positive" });
    await expect(sql`
      UPDATE public.shifts SET ends_at = ends_at + interval '1 minute' WHERE id = ${shift}
    `).rejects.toMatchObject({ code: "23514", constraint_name: "shifts_end_matches_duration" });
  });

  test("keeps Closed shifts read-only and rejects unknown edit fields", async () => {
    const sql = getDb();
    const [program] = await sql<{ id: string }[]>`
      INSERT INTO public.programs (name, description, created_by)
      VALUES ('Closed shift', 'Fixture', ${coordinator.id}) RETURNING id
    `;
    const shift = await createShift(coordinator, program.id, {
      date: "2027-02-03",
      startTime: "09:00",
      durationMinutes: 60,
      location: "Original",
      requiredHeadcount: 1,
    });
    await expect(updateShift(coordinator, shift.id, { state: "closed" })).rejects.toMatchObject({ code: "VALIDATION" });
    await sql`UPDATE public.shifts SET closed_at = ends_at, closed_by = ${coordinator.id} WHERE id = ${shift.id}`;
    await expect(updateShift(coordinator, shift.id, { location: "New location" })).rejects.toMatchObject({ code: "SHIFT_CLOSED" });
    await deleteShift(coordinator, shift.id);
    expect(await sql`SELECT COUNT(*)::int AS count FROM public.shift_status WHERE id = ${shift.id}`).toEqual([{ count: 0 }]);
    expect(await sql`SELECT type FROM public.shift_events WHERE shift_id = ${shift.id}`).toEqual([{ type: "created" }]);
  });

  test("cancels active signups exactly once, preserves history, and frees the volunteer’s time", async () => {
    const startsAt = new Date("2027-02-04T08:00:00Z");
    const shift = await addShift("Withdrawn shift", startsAt);
    const sql = getDb();
    const [active] = await sql<{ id: string }[]>`SELECT id FROM public.signups WHERE shift_id = ${shift}`;
    const previousCancellation = new Date("2027-01-01T00:00:00Z");
    const [previous] = await sql<{ id: string }[]>`
      INSERT INTO public.signups (shift_id, volunteer_id, created_by, status, cancelled_by, cancelled_at)
      VALUES (${shift}, ${volunteer.id}, ${coordinator.id}, 'cancelled', ${coordinator.id}, ${previousCancellation})
      RETURNING id
    `;
    const deletedAt = new Date("2027-01-02T00:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: deletedAt });

    await deleteShift(coordinator, shift);
    await expect(deleteShift(coordinator, shift)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await sql`SELECT deleted_at, updated_at FROM public.shifts WHERE id = ${shift}`).toEqual([
      { deleted_at: deletedAt, updated_at: deletedAt },
    ]);
    expect(await sql`SELECT id FROM public.shift_status WHERE id = ${shift}`).toHaveLength(0);
    expect(await sql`
      SELECT id, status, cancelled_at, cancelled_by, lower(during) AS starts_at
      FROM public.signups WHERE shift_id = ${shift} ORDER BY cancelled_at
    `).toEqual([
      { id: previous.id, status: "cancelled", cancelled_at: previousCancellation, cancelled_by: coordinator.id, starts_at: startsAt },
      { id: active.id, status: "cancelled", cancelled_at: deletedAt, cancelled_by: coordinator.id, starts_at: startsAt },
    ]);
    expect(await sql`
      SELECT type, actor_id, volunteer_id, signup_id, created_at FROM public.shift_events WHERE shift_id = ${shift}
    `).toEqual([
      { type: "cancellation", actor_id: coordinator.id, volunteer_id: volunteer.id, signup_id: active.id, created_at: deletedAt },
    ]);
    await expect(addShift("Replacement shift", startsAt)).resolves.toEqual(expect.any(String));
  });

  test("rolls deletion back if the timeline write fails and protects Closed signup records", async () => {
    const shift = await addShift("Protected shift", new Date("2027-02-05T08:00:00Z"));
    const sql = getDb();
    await sql`
      ALTER TABLE public.shift_events ADD CONSTRAINT test_reject_cancellation
      CHECK (type <> 'cancellation') NOT VALID
    `;
    try {
      await expect(deleteShift(coordinator, shift)).rejects.toMatchObject({ constraint_name: "test_reject_cancellation" });
    } finally {
      await sql`ALTER TABLE public.shift_events DROP CONSTRAINT test_reject_cancellation`;
    }
    expect(await sql`SELECT deleted_at FROM public.shifts WHERE id = ${shift}`).toEqual([{ deleted_at: null }]);
    expect(await sql`SELECT status, cancelled_at FROM public.signups WHERE shift_id = ${shift}`).toEqual([
      { status: "active", cancelled_at: null },
    ]);
    expect(await sql`SELECT id FROM public.shift_events WHERE shift_id = ${shift}`).toHaveLength(0);
    await sql`UPDATE public.shifts SET closed_at = ends_at, closed_by = ${coordinator.id} WHERE id = ${shift}`;
    await expect(deleteShift(coordinator, shift)).rejects.toMatchObject({ code: "SHIFT_CLOSED" });
    expect(await sql`SELECT state, signup_count FROM public.shift_status WHERE id = ${shift}`).toEqual([
      { state: "closed", signup_count: "1" },
    ]);
  });

  test("checks signup permissions and records Open, Partially Filled, and Filled transitions", async () => {
    const sql = getDb();
    const shift = await addEmptyShift("Signup permissions", new Date("2027-03-01T08:00:00Z"), 2);
    const second = await addVolunteer("second");
    const third = await addVolunteer("third");
    await addProgramMembers(shift.program_id, volunteer, second, third);
    await expect(createSignup(coordinator, shift.id)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(createSignup(coordinator, shift.id, { volunteerId: coordinator.id })).rejects.toMatchObject({ code: "NOT_A_MEMBER" });
    await expect(createSignup(volunteer, shift.id, { volunteerId: second.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createSignup(volunteer, shift.id, { state: "filled" })).rejects.toMatchObject({ code: "VALIDATION" });

    const first = await createSignup(volunteer, shift.id, { volunteerId: volunteer.id.toUpperCase() });
    const secondSignup = await createSignup(coordinator, shift.id, { volunteerId: second.id });
    expect(first).toMatchObject({ volunteer_id: volunteer.id, created_by: volunteer.id, status: "active" });
    expect(secondSignup).toMatchObject({ volunteer_id: second.id, created_by: coordinator.id, status: "active" });
    await expect(createSignup(volunteer, shift.id)).rejects.toMatchObject({ code: "ALREADY_SIGNED_UP" });
    await expect(createSignup(third, shift.id)).rejects.toMatchObject({ code: "SHIFT_FULL", message: expect.stringContaining("2 of 2") });
    await expect(updateShift(coordinator, shift.id, { requiredHeadcount: 1 })).rejects.toMatchObject({
      code: "HEADCOUNT_BELOW_SIGNUPS",
      message: "Enter a headcount of at least 2 to cover the active signups.",
    });
    expect(await sql`
      SELECT type, from_state, to_state, actor_id, volunteer_id, signup_id
      FROM public.shift_events WHERE shift_id = ${shift.id}
    `).toEqual(expect.arrayContaining([
      { type: "signup", from_state: null, to_state: null, actor_id: volunteer.id, volunteer_id: volunteer.id, signup_id: first.id },
      { type: "state_changed", from_state: "open", to_state: "partial", actor_id: volunteer.id, volunteer_id: volunteer.id, signup_id: first.id },
      { type: "signup", from_state: null, to_state: null, actor_id: coordinator.id, volunteer_id: second.id, signup_id: secondSignup.id },
      { type: "state_changed", from_state: "partial", to_state: "filled", actor_id: coordinator.id, volunteer_id: second.id, signup_id: secondSignup.id },
    ]));
    expect(await sql`SELECT id FROM public.shift_events WHERE shift_id = ${shift.id}`).toHaveLength(4);

    await sql`UPDATE public.programs SET archived_at = now() WHERE id = ${shift.program_id}`;
    await expect(createSignup(third, shift.id)).rejects.toMatchObject({ code: "PROGRAM_ARCHIVED" });
    await sql`UPDATE public.shifts SET closed_at = ends_at, closed_by = ${coordinator.id} WHERE id = ${shift.id}`;
    await expect(createSignup(third, shift.id)).rejects.toMatchObject({ code: "SHIFT_CLOSED" });
  });

  test("maps a cross-program overlap and rolls back when a signup event fails", async () => {
    const sql = getDb();
    const first = await addEmptyShift("Signup window", new Date("2027-03-02T08:00:00Z"));
    const overlap = await addEmptyShift("Overlapping signup", new Date("2027-03-02T08:30:00Z"));
    const adjacent = await addEmptyShift("Adjacent signup", new Date("2027-03-02T09:00:00Z"));
    for (const shift of [first, overlap, adjacent]) await addProgramMembers(shift.program_id, volunteer);
    await createSignup(volunteer, first.id);
    await expect(createSignup(volunteer, overlap.id)).rejects.toMatchObject({ code: "OVERLAP" });

    await sql`
      ALTER TABLE public.shift_events ADD CONSTRAINT test_reject_signup_event CHECK (type <> 'state_changed') NOT VALID
    `;
    try {
      await expect(createSignup(volunteer, adjacent.id)).rejects.toMatchObject({ constraint_name: "test_reject_signup_event" });
    } finally {
      await sql`ALTER TABLE public.shift_events DROP CONSTRAINT test_reject_signup_event`;
    }
    expect(await sql`SELECT id FROM public.signups WHERE shift_id IN (${overlap.id}, ${adjacent.id})`).toHaveLength(0);
    expect(await sql`SELECT id FROM public.shift_events WHERE shift_id IN (${overlap.id}, ${adjacent.id})`).toHaveLength(0);
    await expect(createSignup(volunteer, adjacent.id)).resolves.toMatchObject({ status: "active" });
  });

  test("offers the last spot to exactly one of five separate database connections", async () => {
    const sql = getDb();
    const shift = await addEmptyShift("Last spot", new Date("2027-03-03T08:00:00Z"));
    const members = await Promise.all(Array.from({ length: 5 }, (_, index) => addVolunteer(`racer-${index}`)));
    await addProgramMembers(shift.program_id, ...members);
    const worker = `
      import { getDb } from "./src/server/db.ts";
      import { createSignup } from "./src/server/signups.ts";
      const [shiftId, id] = process.argv.slice(1);
      const sql = getDb();
      try {
        const [{ pid }] = await sql\`SELECT pg_backend_pid() AS pid\`;
        const actor = { id, role: "volunteer" };
        const code = await createSignup(actor, shiftId).then(() => "created", error => error.code);
        console.log(JSON.stringify({ code, pid }));
      } finally {
        await sql.end({ timeout: 2 });
      }
    `;
    const blocker = connectDatabase("DATABASE_URL");
    let attempts: Promise<PromiseSettledResult<{ code: string; pid: number }>[]> | undefined;
    try {
      await blocker.begin(async (connection) => {
        await connection`SELECT id FROM public.shifts WHERE id = ${shift.id} FOR UPDATE`;
        attempts = Promise.allSettled(members.map(async (member) => {
          const { stdout } = await run(process.execPath, [
            "--experimental-strip-types", "--input-type=module", "--eval", worker, "--", shift.id, member.id,
          ], { timeout: 10_000 });
          return JSON.parse(stdout) as { code: string; pid: number };
        }));
        const deadline = Date.now() + 4_000;
        let waiting = 0;
        while (waiting < members.length && Date.now() < deadline) {
          const [result] = await sql<{ count: number }[]>`
            SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%FOR UPDATE%'
          `;
          waiting = result.count;
          if (waiting < members.length) await delay(20);
        }
        expect(waiting).toBe(5);
      });
    } finally {
      await blocker.end({ timeout: 2 });
      await attempts;
    }
    const results = (await attempts ?? []).map((attempt) => {
      if (attempt.status === "rejected") throw attempt.reason;
      return attempt.value;
    });
    expect(new Set(results.map(({ pid }) => pid)).size).toBe(5);
    expect(results.map(({ code }) => code).sort()).toEqual([
      "SHIFT_FULL", "SHIFT_FULL", "SHIFT_FULL", "SHIFT_FULL", "created",
    ]);
    expect(await sql`SELECT state, signup_count FROM public.shift_status WHERE id = ${shift.id}`).toEqual([
      { state: "filled", signup_count: "1" },
    ]);
    expect(await sql`SELECT type FROM public.shift_events WHERE shift_id = ${shift.id} ORDER BY type`).toEqual([
      { type: "signup" }, { type: "state_changed" },
    ]);
  }, 15_000);

  test("scopes shift details and lets only the owner or a coordinator cancel a signup", async () => {
    const sql = getDb();
    const shift = await addEmptyShift("Cancel and rejoin", new Date("2027-03-04T08:00:00Z"), 2);
    const teammate = await addVolunteer("cancellation-teammate");
    const outsider = await addVolunteer("cancellation-outsider");
    await addProgramMembers(shift.program_id, volunteer, teammate);
    const first = await createSignup(volunteer, shift.id);
    const second = await createSignup(teammate, shift.id);

    await expect(getShiftDetails(outsider, shift.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await getShiftDetails(volunteer, shift.id)).signups).toEqual([
      { id: first.id, volunteer_id: volunteer.id, name: volunteer.name, email: null },
    ]);
    expect((await getShiftDetails(coordinator, shift.id)).signups.map(({ email }) => email).sort())
      .toEqual([teammate.email, volunteer.email].sort());
    await expect(cancelSignup(teammate, first.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(cancelSignup(volunteer, first.id, { state: "open" })).rejects.toMatchObject({ code: "VALIDATION" });

    await cancelSignup(volunteer, first.id);
    await expect(cancelSignup(volunteer, first.id)).rejects.toMatchObject({ code: "ALREADY_CANCELLED" });
    expect((await getShiftDetails(volunteer, shift.id)).shift.state).toBe("partial");
    await cancelSignup(coordinator, second.id);
    expect((await getShiftDetails(volunteer, shift.id)).shift.state).toBe("open");
    expect(await sql`
      SELECT signup_id, actor_id FROM public.shift_events WHERE shift_id = ${shift.id} AND type = 'cancellation'
    `).toEqual(expect.arrayContaining([
      { signup_id: first.id, actor_id: volunteer.id }, { signup_id: second.id, actor_id: coordinator.id },
    ]));
    expect(await sql`
      SELECT from_state, to_state FROM public.shift_events
      WHERE signup_id IN (${first.id}, ${second.id}) AND type = 'state_changed' AND to_state != 'filled' AND from_state != 'open'
    `).toEqual(expect.arrayContaining([
      { from_state: "filled", to_state: "partial" }, { from_state: "partial", to_state: "open" },
    ]));
    const rejoined = await createSignup(volunteer, shift.id);
    expect(rejoined.id).not.toBe(first.id);
  });

  test("clears a dismissal when cancellation drops a Filled shift within local day three", async () => {
    const sql = getDb();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-11-30T20:00:00Z") });
    const dayThree = await addEmptyShift("Cancel on day three", new Date("2027-12-04T17:45:00Z"));
    const dayFour = await addEmptyShift("Cancel on day four", new Date("2027-12-05T17:45:00Z"));
    const ended = await addEmptyShift("Cancel after end", new Date("2027-11-30T18:30:00Z"));
    const partial = await addEmptyShift("Cancel from partial", new Date("2027-12-01T10:00:00Z"), 2);
    for (const shift of [dayThree, dayFour, ended, partial]) {
      await addProgramMembers(shift.program_id, volunteer);
      const signup = await createSignup(coordinator, shift.id, { volunteerId: volunteer.id });
      await sql`INSERT INTO public.alert_dismissals (shift_id, dismissed_by) VALUES (${shift.id}, ${coordinator.id})`;
      await cancelSignup(volunteer, signup.id);
    }
    expect((await sql`SELECT shift_id FROM public.alert_dismissals WHERE shift_id IN ${sql([dayThree.id, dayFour.id, ended.id, partial.id])}`)
      .map(({ shift_id }) => shift_id).sort()).toEqual([dayFour.id, ended.id, partial.id].sort());
  });

  test("closes at the exact end time and keeps the roster and its timeline immutable", async () => {
    const sql = getDb();
    const startsAt = new Date("2027-03-05T08:00:00Z");
    const endsAt = new Date("2027-03-05T09:00:00Z");
    const shift = await addEmptyShift("Close boundary", startsAt);
    const laterVolunteer = await addVolunteer("after-close");
    await addProgramMembers(shift.program_id, volunteer, laterVolunteer);
    const signup = await createSignup(volunteer, shift.id);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(endsAt.getTime() - 1) });
    await expect(closeShift(volunteer, shift.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(closeShift(coordinator, shift.id)).rejects.toMatchObject({
      code: "TOO_EARLY_TO_CLOSE",
      message: "Wait until the shift ends before closing it.",
    });
    await expect(closeShift(coordinator, shift.id, { state: "closed" })).rejects.toMatchObject({ code: "VALIDATION" });
    vi.setSystemTime(endsAt);
    expect(await closeShift(coordinator, shift.id)).toMatchObject({ closed_at: endsAt, closed_by: coordinator.id });
    await expect(closeShift(coordinator, shift.id)).rejects.toMatchObject({ code: "SHIFT_CLOSED" });
    await expect(createSignup(laterVolunteer, shift.id)).rejects.toMatchObject({ code: "SHIFT_CLOSED" });
    await expect(cancelSignup(volunteer, signup.id)).rejects.toMatchObject({ code: "SHIFT_CLOSED" });
    await expect(updateShift(coordinator, shift.id, { location: "Declined" })).rejects.toMatchObject({ code: "SHIFT_CLOSED" });

    expect((await getShiftDetails(coordinator, shift.id)).shift).toMatchObject({ state: "closed", signup_count: "1" });
    expect(await sql`
      SELECT type, from_state, to_state, actor_id FROM public.shift_events
      WHERE shift_id = ${shift.id} AND created_at = ${endsAt} ORDER BY type
    `).toEqual([
      { type: "closed", from_state: null, to_state: null, actor_id: coordinator.id },
      { type: "state_changed", from_state: "filled", to_state: "closed", actor_id: coordinator.id },
    ]);
    await expect(sql`UPDATE public.shift_events SET note = 'changed' WHERE shift_id = ${shift.id}`).rejects.toThrow("append-only");
    await expect(sql`DELETE FROM public.shift_events WHERE shift_id = ${shift.id}`).rejects.toThrow("append-only");
    await expect(sql`TRUNCATE public.shift_events`).rejects.toThrow("append-only");
  });

  test("rolls back cancellation and closure when the timeline write fails", async () => {
    const sql = getDb();
    const shift = await addEmptyShift("Lifecycle rollback", new Date("2027-03-06T08:00:00Z"));
    await addProgramMembers(shift.program_id, volunteer);
    const signup = await createSignup(volunteer, shift.id);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-06T09:00:00Z") });
    await sql`
      ALTER TABLE public.shift_events ADD CONSTRAINT test_lifecycle_rollback CHECK (type <> 'state_changed') NOT VALID
    `;
    try {
      await expect(cancelSignup(volunteer, signup.id)).rejects.toMatchObject({ constraint_name: "test_lifecycle_rollback" });
      await expect(closeShift(coordinator, shift.id)).rejects.toMatchObject({ constraint_name: "test_lifecycle_rollback" });
    } finally {
      await sql`ALTER TABLE public.shift_events DROP CONSTRAINT test_lifecycle_rollback`;
    }
    const { shift: openShift, signups } = await getShiftDetails(volunteer, shift.id);
    expect(openShift).toMatchObject({ state: "filled", signup_count: "1" });
    expect(signups.map(({ id }) => id)).toEqual([signup.id]);
    expect(await sql`SELECT type FROM public.shift_events WHERE shift_id = ${shift.id} ORDER BY type`).toEqual([
      { type: "signup" }, { type: "state_changed" },
    ]);
  });

  test("reads every timeline event in order and appends coordinator notes to a Closed shift", async () => {
    const { program_id: programId, id: emptyShiftId } = await addEmptyShift("Timeline program", new Date("2027-03-10T02:00:00Z"));
    const outsider = await addVolunteer("timeline-outsider");
    await addProgramMembers(programId, volunteer);
    expect((await getShiftDetails(volunteer, emptyShiftId)).events).toEqual([]);

    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-10T02:00:00Z") });
    const shift = await createShift(coordinator, programId, {
      date: "2027-03-10", startTime: "09:00", durationMinutes: 60, location: "Workshop", requiredHeadcount: 1,
    });
    vi.setSystemTime(new Date("2027-03-10T02:00:01Z"));
    await updateShift(coordinator, shift.id, { location: "Tool shed" });
    vi.setSystemTime(new Date("2027-03-10T02:00:02Z"));
    const signup = await createSignup(coordinator, shift.id, { volunteerId: volunteer.id });
    vi.setSystemTime(new Date("2027-03-10T02:00:03Z"));
    await cancelSignup(volunteer, signup.id);
    vi.setSystemTime(shift.ends_at);
    await closeShift(coordinator, shift.id);

    await expect(addShiftNote(volunteer, shift.id, { note: "Attempted note" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getShiftDetails(outsider, shift.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const body of [{ note: "   " }, { note: "long".repeat(501) }, { note: "note", type: "updated" }]) {
      await expect(addShiftNote(coordinator, shift.id, body)).rejects.toMatchObject({ code: "VALIDATION" });
    }
    vi.setSystemTime(new Date(shift.ends_at.getTime() + 1000));
    const note = "Check <strong>stock</strong>\nKeep this line break.";
    const event = await addShiftNote(coordinator, shift.id, { note: `  ${note}  ` });
    const { events } = await getShiftDetails(volunteer, shift.id);
    expect(events.map(({ type }) => type)).toEqual([
      "created", "updated", "signup", "state_changed", "cancellation", "state_changed", "closed", "state_changed", "note",
    ]);
    expect(events[2]).toMatchObject({ actor_name: coordinator.name, volunteer_name: volunteer.name });
    expect(events[3]).toMatchObject({ from_state: "open", to_state: "filled" });
    expect(events[4]).toMatchObject({ actor_name: volunteer.name, volunteer_name: volunteer.name });
    expect(events[7]).toMatchObject({ from_state: "open", to_state: "closed" });
    expect(events[8]).toMatchObject({ id: event.id, actor_name: coordinator.name, note });
    expect(events[8]).not.toHaveProperty("email");

    await deleteShift(coordinator, emptyShiftId);
    await expect(addShiftNote(coordinator, emptyShiftId, { note: "Deleted shift" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  describe("Shift discovery", () => {
    type Fixture = Awaited<ReturnType<typeof addEmptyShift>>;
    let early: Fixture;
    let tied: Fixture;
    let partial: Fixture;
    let previous: Fixture;
    let closed: Fixture;
    let archived: Fixture;
    let unassigned: Account;
    const q = "discovery";

    beforeAll(async () => {
      const sql = getDb();
      early = await addEmptyShift("Discovery Early%", new Date("2028-01-01T18:30:00Z"));
      tied = await addEmptyShift("Discovery EarlyX", new Date("2028-01-01T18:30:00Z"));
      partial = await addEmptyShift("Discovery Partial", new Date("2028-01-02T10:00:00Z"), 2);
      previous = await addEmptyShift("Discovery Prior", new Date("2028-01-01T18:29:00Z"));
      closed = await addEmptyShift("Discovery Closed", new Date("2028-01-02T18:30:00Z"));
      archived = await addEmptyShift("Discovery Archive", new Date("2028-01-02T11:00:00Z"));
      const deleted = await addEmptyShift("Discovery Deleted", new Date("2028-01-02T12:00:00Z"));
      unassigned = await addVolunteer("discovery-unassigned");
      const otherMember = await addVolunteer("discovery-other");
      for (const shift of [early, partial, archived]) await addProgramMembers(shift.program_id, volunteer);
      await addProgramMembers(previous.program_id, otherMember);
      await createSignup(volunteer, partial.id);
      await createSignup(otherMember, previous.id);
      await sql`UPDATE public.shifts SET location = 'Workshop _east!' WHERE id = ${partial.id}`;
      await sql`UPDATE public.shifts SET location = 'Workshop Xeast!' WHERE id = ${tied.id}`;
      await sql`UPDATE public.shifts SET closed_at = ends_at, closed_by = ${coordinator.id} WHERE id = ${closed.id}`;
      await sql`UPDATE public.shifts SET deleted_at = starts_at WHERE id = ${deleted.id}`;
      await sql`UPDATE public.programs SET archived_at = now() WHERE id = ${archived.program_id}`;
    });

    async function matchingIds(input: Record<string, string>, actor = coordinator) {
      return (await discoverShifts(actor, input)).items.map(({ id }) => id);
    }

    test("filters by membership, program, literal search, state, and local calendar dates", async () => {
      const firstDay = [early.id, tied.id].sort();
      expect(await matchingIds({ q }, volunteer)).toEqual([early.id, partial.id]);
      expect(await discoverShifts(unassigned, { q })).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
      await expect(discoverShifts(volunteer, { programId: previous.program_id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await matchingIds({ programId: early.program_id }, volunteer)).toEqual([early.id]);
      expect(await matchingIds({ programId: archived.program_id }, volunteer)).toEqual([archived.id]);
      expect(await matchingIds({ q: "EARLY%" })).toEqual([early.id]);
      expect(await matchingIds({ q: "_EAST!" })).toEqual([partial.id]);
      expect(await matchingIds({ q, state: "open" })).toEqual(firstDay);
      expect(await matchingIds({ q, state: "partial" })).toEqual([partial.id]);
      expect(await matchingIds({ q, state: "filled" })).toEqual([previous.id]);
      expect(await matchingIds({ q, state: "closed" })).toEqual([closed.id]);
      expect(await matchingIds({ q, from: "2028-01-02", to: "2028-01-02" })).toEqual([...firstDay, partial.id]);
      expect(await matchingIds({ q, from: "2028-01-02" })).toEqual([...firstDay, partial.id, closed.id]);
      expect(await matchingIds({ q, to: "2028-01-02" })).toEqual([previous.id, ...firstDay, partial.id]);
    });

    test("sorts deterministically and preserves the filtered total beyond the last page", async () => {
      const tiedIds = [early.id, tied.id].sort();
      const midnightIds = [...tiedIds, closed.id].sort();
      expect(await matchingIds({ q, sort: "date", order: "desc" })).toEqual([closed.id, partial.id, ...tiedIds, previous.id]);
      expect(await matchingIds({ q, sort: "start" })).toEqual([...midnightIds, partial.id, previous.id]);
      expect(await matchingIds({ q, sort: "state", order: "desc" })).toEqual([closed.id, previous.id, partial.id, ...tiedIds]);
      const first = await discoverShifts(coordinator, { q, pageSize: "2" });
      expect(first).toMatchObject({ page: 1, pageSize: 2, total: 5 });
      expect(first.items.map(({ id }) => id)).toEqual([previous.id, tiedIds[0]]);
      expect(first.items[0]).not.toHaveProperty("total");
      expect(await matchingIds({ q, page: "2", pageSize: "2" })).toEqual([tiedIds[1], partial.id]);
      expect(await discoverShifts(coordinator, { q, page: "4", pageSize: "2" })).toEqual({ items: [], total: 5, page: 4, pageSize: 2 });
      expect(await discoverShifts(volunteer, { q, page: "4", pageSize: "2" })).toEqual({ items: [], total: 2, page: 4, pageSize: 2 });
      expect(await discoverShifts(coordinator, { q: "nothing found here" })).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    });

    test("rejects invalid list parameters before querying", async () => {
      await expect(discoverShifts(coordinator, { sort: "program_name", pageSize: "51" })).rejects.toMatchObject({
        code: "VALIDATION",
        fields: {
          sort: ["Sort by date, start time, or fill state."],
          pageSize: ["Choose a page size from 1 to 50."],
        },
      });
      for (const filters of [
        { order: "up" }, { state: "unknown" }, { page: "0" }, { page: "1e2" },
        { from: "2028-02-30" }, { to: "0000-01-01" },
        { from: "2028-01-03", to: "2028-01-01" }, { programId: "not-a-uuid" }, { includeArchived: "true" },
      ]) {
        await expect(discoverShifts(coordinator, filters)).rejects.toMatchObject({ code: "VALIDATION" });
      }
    });
  });

  describe("Recurring schedules", () => {
    const pattern = {
      from: "2027-04-05", to: "2027-04-26", weekday: 1, startTime: "09:30",
      durationMinutes: 90, location: "  Community Hall  ", requiredHeadcount: 4,
    };

    test("blocks both scheduling paths during archive and allows them after restoring", async () => {
      const shift = await addEmptyShift("Archived scheduling", new Date("2027-04-04T09:00:00Z"));
      const programId = shift.program_id;
      const manual = { date: "2027-04-04", startTime: "09:00", durationMinutes: 45, location: "Restore verification", requiredHeadcount: 1 };
      await setProgramArchived(coordinator, programId, true);
      await expect(createShift(coordinator, programId, manual)).rejects.toMatchObject({ code: "PROGRAM_ARCHIVED" });
      await expect(generateSchedule(coordinator, programId, pattern)).rejects.toMatchObject({ code: "PROGRAM_ARCHIVED" });
      expect((await getShiftDetails(coordinator, shift.id)).shift.id).toBe(shift.id);
      await setProgramArchived(coordinator, programId, false);
      await expect(createShift(coordinator, programId, manual)).resolves.toMatchObject({ location: manual.location });
      expect((await generateSchedule(coordinator, programId, pattern)).created).toHaveLength(4);
    });

    test("reports holiday and occupied slots, and reruns preserve earlier shifts and events", async () => {
      const { program_id: programId } = await addEmptyShift("Recurring workshop", new Date("2027-04-04T09:00:00Z"));
      const existing = await createShift(coordinator, programId, {
        date: "2027-04-19", startTime: "09:30", durationMinutes: 75, location: "Existing shift", requiredHeadcount: 3,
      });
      const input = { ...pattern, holidays: ["2027-04-12", "2027-04-13"] };
      const result = await generateSchedule(coordinator, programId, input);
      expect(result.created.map(({ date, starts_at, ends_at, location, required_headcount }) => ({
        date, start: starts_at.toISOString(), end: ends_at.toISOString(), location, required_headcount,
      }))).toEqual([
        { date: "2027-04-05", start: "2027-04-05T04:00:00.000Z", end: "2027-04-05T05:30:00.000Z", location: "Community Hall", required_headcount: 4 },
        { date: "2027-04-26", start: "2027-04-26T04:00:00.000Z", end: "2027-04-26T05:30:00.000Z", location: "Community Hall", required_headcount: 4 },
      ]);
      expect(result.skipped).toEqual([
        { date: "2027-04-12", reason: "holiday" },
        { date: "2027-04-19", reason: "already_exists" },
      ]);
      expect(await generateSchedule(coordinator, programId, input)).toEqual({
        created: [],
        skipped: [
          { date: "2027-04-05", reason: "already_exists" },
          { date: "2027-04-12", reason: "holiday" },
          { date: "2027-04-19", reason: "already_exists" },
          { date: "2027-04-26", reason: "already_exists" },
        ],
      });
      const sql = getDb();
      expect(await sql`SELECT location, duration_minutes FROM public.shifts WHERE id = ${existing.id}`)
        .toEqual([{ location: "Existing shift", duration_minutes: 75 }]);
      expect(await sql`
        SELECT shift_id, type, actor_id FROM public.shift_events
        WHERE shift_id IN ${sql(result.created.map(({ id }) => id))} ORDER BY shift_id
      `).toEqual(result.created.map(({ id }) => id).sort().map((id) => ({
        shift_id: id, type: "created", actor_id: coordinator.id,
      })));
      await deleteShift(coordinator, result.created[0].id);
      expect((await generateSchedule(coordinator, programId, input)).created.map(({ date }) => date)).toEqual(["2027-04-05"]);
    });

    test("uses local clock time across daylight saving and rejects a nonexistent occurrence before writing", async () => {
      const { program_id: programId } = await addEmptyShift("DST workshop", new Date("2025-03-01T09:00:00Z"));
      const originalZone = process.env.ORG_TIMEZONE;
      vi.stubEnv("ORG_TIMEZONE", "America/New_York");
      try {
        const input = { ...pattern, from: "2025-03-02", to: "2025-03-16", weekday: 7, startTime: "09:00" };
        const result = await generateSchedule(coordinator, programId, input);
        expect(result.created.map(({ starts_at }) => starts_at.toISOString())).toEqual([
          "2025-03-02T14:00:00.000Z", "2025-03-09T13:00:00.000Z", "2025-03-16T13:00:00.000Z",
        ]);
        await expect(generateSchedule(coordinator, programId, { ...input, startTime: "02:30" })).rejects.toMatchObject({
          code: "VALIDATION", fields: { startTime: [expect.stringContaining("2025-03-09")] },
        });
        const sql = getDb();
        expect(await sql`SELECT count(*)::int AS count FROM public.shifts WHERE program_id = ${programId}`).toEqual([{ count: 4 }]);
        const excludingGap = await generateSchedule(coordinator, programId, {
          ...input, startTime: "02:30", holidays: ["2025-03-09"],
        });
        expect(excludingGap.created.map(({ date }) => date)).toEqual(["2025-03-02", "2025-03-16"]);
        expect(excludingGap.skipped).toEqual([{ date: "2025-03-09", reason: "holiday" }]);
      } finally {
        vi.stubEnv("ORG_TIMEZONE", originalZone);
      }
    });

    test("validates access and ranges and rolls back the batch if a creation event fails", async () => {
      const { program_id: programId, id: originalShift } = await addEmptyShift("Schedule rollback", new Date("2027-04-04T10:00:00Z"));
      await expect(generateSchedule(volunteer, programId, pattern)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(generateSchedule(coordinator, randomUUID(), pattern)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(generateSchedule(coordinator, programId, { ...pattern, to: "2027-04-04" })).rejects.toMatchObject({
        code: "VALIDATION",
        fields: { to: ["The end date must be on or after the start date."] },
      });
      await expect(generateSchedule(coordinator, programId, { ...pattern, to: "2029-04-05" })).rejects.toMatchObject({
        code: "VALIDATION",
        fields: { to: ["Choose a date range of up to 366 days."] },
      });
      for (const input of [
        { ...pattern, weekday: 0 }, { ...pattern, holidays: ["2027-04-31"] }, { ...pattern, state: "open" },
      ]) {
        await expect(generateSchedule(coordinator, programId, input)).rejects.toMatchObject({ code: "VALIDATION" });
      }
      expect(await generateSchedule(coordinator, programId, { ...pattern, from: "2027-04-06", to: "2027-04-06" }))
        .toEqual({ created: [], skipped: [] });
      const sql = getDb();
      await sql`
        ALTER TABLE public.shift_events ADD CONSTRAINT test_generator_event_failure CHECK (type <> 'created') NOT VALID
      `;
      try {
        await expect(generateSchedule(coordinator, programId, pattern))
          .rejects.toMatchObject({ constraint_name: "test_generator_event_failure" });
      } finally {
        await sql`ALTER TABLE public.shift_events DROP CONSTRAINT test_generator_event_failure`;
      }
      expect(await sql`SELECT id FROM public.shifts WHERE program_id = ${programId}`).toEqual([{ id: originalShift }]);
    });
  });

  test("lists current understaffed alerts for the signed-in user's programs", async () => {
    const reference = new Date("2031-11-30T18:40:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: reference });
    const alertShift = (name: string, time: string, headcount?: number) => addEmptyShift(name, new Date(time), headcount);
    await alertShift("Previous local day", "2031-11-30T18:29:59Z");
    const first = await alertShift("Local midnight", "2031-11-30T18:30:00Z");
    const ended = await alertShift("Exact end", "2031-11-30T18:35:00Z");
    const filled = await alertShift("Filled alert candidate", "2031-12-01T09:00:00Z");
    const closed = await alertShift("Closed alert candidate", "2031-12-01T11:00:00Z");
    const deleted = await alertShift("Deleted alert candidate", "2031-12-01T12:00:00Z");
    const archived = await alertShift("Archived alert candidate", "2031-12-02T10:00:00Z");
    const other = await alertShift("Other program alert", "2031-12-03T09:00:00Z");
    const dismissed = await alertShift("Dismissed alert candidate", "2031-12-03T12:00:00Z");
    const last = await alertShift("End of local day three", "2031-12-04T18:29:59Z", 2);
    await alertShift("Start of local day four", "2031-12-04T18:30:00Z");

    for (const shift of [first, last, filled, archived, dismissed]) {
      await addProgramMembers(shift.program_id, volunteer);
    }
    await createSignup(volunteer, filled.id);
    await createSignup(volunteer, last.id);
    const sql = getDb();
    await sql`UPDATE public.shifts SET duration_minutes = 5, ends_at = ${reference} WHERE id = ${ended.id}`;
    await sql`UPDATE public.shifts SET closed_at = ends_at, closed_by = ${coordinator.id} WHERE id = ${closed.id}`;
    await sql`UPDATE public.shifts SET deleted_at = ${reference} WHERE id = ${deleted.id}`;
    await sql`UPDATE public.programs SET archived_at = ${reference} WHERE id = ${archived.program_id}`;
    await sql`INSERT INTO public.alert_dismissals (shift_id, dismissed_by) VALUES (${dismissed.id}, ${coordinator.id})`;

    expect((await getAlerts(await sessionRequest("/api/alerts"))).status).toBe(401);
    const forCoordinator = await getAlerts(await sessionRequest("/api/alerts", coordinator));
    expect(forCoordinator.status).toBe(200);
    expect(forCoordinator.headers.get("Cache-Control")).toBe("no-store");
    expect(await forCoordinator.json()).toEqual({ items: [
      expect.objectContaining({ id: first.id, state: "open", signup_count: "0" }),
      expect.objectContaining({ id: other.id, state: "open" }),
      expect.objectContaining({ id: last.id, state: "partial", signup_count: "1", required_headcount: 2 }),
    ] });
    const forVolunteer = await getAlerts(await sessionRequest("/api/alerts", volunteer));
    expect(forVolunteer.status).toBe(200);
    expect(await forVolunteer.json()).toEqual({ items: [
      expect.objectContaining({ id: first.id, program_id: first.program_id }),
      expect.objectContaining({ id: last.id, program_id: last.program_id }),
    ] });
    const noMember = await addVolunteer("alert-no-membership");
    const noMembership = await getAlerts(await sessionRequest("/api/alerts", noMember));
    expect(await noMembership.json()).toEqual({ items: [] });
    expect(await Promise.all([countAlerts(coordinator), countAlerts(volunteer), countAlerts(noMember)]))
      .toEqual([3, 2, 0]);
  });

  test("dismisses an alert globally and restores the badge count after a Filled shift loses a signup", async () => {
    const dismissedAt = new Date("2032-10-29T08:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: dismissedAt });
    const shift = await addEmptyShift("Dismiss and restore", new Date("2032-10-30T08:00:00Z"));
    const dayFour = await addEmptyShift("Ineligible dismissal", new Date("2032-11-02T08:00:00Z"));
    await addProgramMembers(shift.program_id, volunteer);
    const sql = getDb();
    const [otherCoordinator] = await sql<Account[]>`
      INSERT INTO public.users (email, name, password_hash, role)
      VALUES ('second-coordinator@example.invalid', 'Second Coordinator', 'test fixture', 'coordinator')
      RETURNING id, email, name, role
    `;
    const dismiss = async (actor?: Account, id = shift.id, origin = alertOrigin, body?: string) => {
      const request = await sessionRequest(`/api/alerts/${id}/dismiss`, actor, {
        method: "POST", headers: { Origin: origin }, body,
      });
      return postAlertDismissal(request, { params: Promise.resolve({ shiftId: id }) });
    };
    expect(await Promise.all([countAlerts(coordinator), countAlerts(volunteer)])).toEqual([1, 1]);
    expect((await dismiss()).status).toBe(401);
    expect((await dismiss(volunteer)).status).toBe(403);
    expect((await dismiss(coordinator, shift.id, "https://elsewhere.example.invalid")).status).toBe(403);
    expect((await dismiss(coordinator, randomUUID())).status).toBe(404);
    expect((await dismiss(coordinator, shift.id, alertOrigin, '{"extra":true}')).status).toBe(400);
    expect((await dismiss(coordinator, dayFour.id)).status).toBe(204);
    expect(await sql`SELECT shift_id FROM public.alert_dismissals WHERE shift_id IN (${shift.id}, ${dayFour.id})`).toEqual([]);

    expect((await dismiss(coordinator)).status).toBe(204);
    vi.setSystemTime(new Date("2032-10-29T08:02:00Z"));
    expect((await dismiss(otherCoordinator)).status).toBe(204);
    expect(await sql`SELECT dismissed_by, dismissed_at FROM public.alert_dismissals WHERE shift_id = ${shift.id}`)
      .toEqual([{ dismissed_by: coordinator.id, dismissed_at: dismissedAt }]);
    expect(await Promise.all([countAlerts(coordinator), countAlerts(volunteer)])).toEqual([0, 0]);
    expect(await (await getAlerts(await sessionRequest("/api/alerts", volunteer))).json()).toEqual({ items: [] });

    const signup = await createSignup(volunteer, shift.id);
    expect((await getShiftDetails(coordinator, shift.id)).shift.state).toBe("filled");
    await cancelSignup(volunteer, signup.id);
    expect(await sql`SELECT shift_id FROM public.alert_dismissals WHERE shift_id = ${shift.id}`).toEqual([]);
    expect(await Promise.all([countAlerts(coordinator), countAlerts(volunteer)])).toEqual([1, 1]);
    expect(await (await getAlerts(await sessionRequest("/api/alerts", volunteer))).json()).toEqual({ items: [
      expect.objectContaining({ id: shift.id, state: "open" }),
    ] });
  });

  test("shows activity to the right roles and keeps a waitlist opening until the volunteer claims it", async () => {
    const started = new Date("2041-07-01T10:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: started });
    const applied = await addVolunteer("activity-applicant");
    const booked = await addVolunteer("activity-booked");
    const outsider = await addVolunteer("activity-outsider");
    const program = await createProgram(coordinator, { name: "Activity Garden", description: "Fixture" });
    const archived = await createProgram(coordinator, { name: "Archived activity", description: "Fixture" });
    await setProgramArchived(coordinator, archived.id, true);
    await requestProgramMembership(applied, program.id);
    await reviewProgramJoinRequest(coordinator, program.id, { volunteerId: applied.id, decision: "approve" });
    await addMember(coordinator, program.id, { email: booked.email });
    const shift = await addProgramShift(program.id, new Date("2041-07-02T10:00:00Z"));
    const signup = await createSignup(booked, shift.id);
    await joinWaitlist(applied, shift.id);

    expect((await getActivityAlerts(coordinator)).items).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "program_created", program_id: program.id }),
      expect.objectContaining({ kind: "program_joined", program_id: program.id, volunteer_name: applied.name }),
      expect.objectContaining({ kind: "shift_signup", shift_id: shift.id, volunteer_name: booked.name }),
    ]));
    const applicant = await getActivityAlerts(applied);
    expect(applicant.items.map(item => item.kind)).toEqual(["program_created", "program_joined"]);
    expect(applicant.unread).toBe(2);
    expect(applicant.offers).toEqual([]);
    expect((await getActivityAlerts(outsider)).items).toMatchObject([{ kind: "program_created", program_id: program.id }]);

    await cancelSignup(booked, signup.id);
    expect((await getActivityAlerts(applied)).offers).toMatchObject([{ id: shift.id }]);
    expect((await getActivityAlerts(booked)).offers).toEqual([]);
    const path = "/api/alerts/read";
    const read = {
      method: "POST", headers: { Origin: alertOrigin, "Content-Type": "application/json" },
      body: JSON.stringify({ through: applicant.through }),
    };
    expect((await postAlertsRead(await sessionRequest(path, undefined, read))).status).toBe(401);
    expect((await postAlertsRead(await sessionRequest(path, applied, read))).status).toBe(204);
    expect((await getActivityAlerts(applied)).unread).toBe(0);
    expect((await getActivityAlerts(applied)).offers).toMatchObject([{ id: shift.id }]);
    expect((await getActivityAlerts(booked)).unread).toBe(3);

    vi.setSystemTime(new Date(started.getTime() + 1000));
    await createSignup(applied, shift.id, { claimWaitlist: true });
    expect((await postAlertsRead(await sessionRequest(path, applied, read))).status).toBe(204);
    const claimed = await getActivityAlerts(applied);
    expect(claimed.unread).toBe(1);
    expect(claimed.offers).toEqual([]);
    expect(claimed.items[0]).toMatchObject({ kind: "shift_signup", shift_id: shift.id, unread: true });
  });

  test("moves a shift to Past at its exact end and excludes it from open totals, upcoming shifts and alerts", async () => {
    const endsAt = new Date("2036-05-07T11:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(endsAt.getTime() - 1) });
    const member = await addVolunteer("past-shift-member");
    const shift = await addEmptyShift("Past shift boundary", new Date("2036-05-07T10:00:00Z"));
    const upcoming = await addProgramShift(shift.program_id, new Date("2036-05-07T12:00:00Z"));
    await addProgramMembers(shift.program_id, member);

    const filters = { programId: shift.program_id, period: "current", state: "open" };
    expect((await discoverShifts(member, filters)).items.map(({ id }) => id)).toEqual([shift.id, upcoming.id]);
    expect(await countAlerts(member)).toBe(2);

    vi.setSystemTime(endsAt);
    expect((await discoverShifts(member, filters)).items.map(({ id }) => id)).toEqual([upcoming.id]);
    expect((await discoverShifts(member, { programId: shift.program_id, from: "2036-05-07" })).items.map(({ id }) => id)).toEqual([upcoming.id]);
    expect((await discoverShifts(member, { programId: shift.program_id, period: "past" })).items).toEqual([
      expect.objectContaining({ id: shift.id, state: "past" }),
    ]);
    expect((await getVolunteerDashboardShifts(member)).available.map(({ id }) => id)).toEqual([upcoming.id]);
    expect(await countAlerts(member)).toBe(1);
    expect(await (await getDashboard(await sessionRequest("/api/dashboard", member))).json()).toMatchObject({
      totals: { shifts: 2, openShifts: 1, closedShifts: 0 },
      byState: { open: 1, past: 1, closed: 0 },
    });

    await expect(createSignup(member, shift.id)).rejects.toMatchObject({ code: "SHIFT_ENDED" });
    await expect(createSignup(coordinator, shift.id, { volunteerId: member.id })).resolves.toMatchObject({ shift_id: shift.id });
    await closeShift(coordinator, shift.id);
    expect((await discoverShifts(member, { programId: shift.program_id, period: "past" })).items).toEqual([
      expect.objectContaining({ id: shift.id, state: "closed" }),
    ]);
  });

  test("aggregates the local week and eight signup buckets within each viewer's programs", async () => {
    const reference = new Date("2033-01-02T19:45:00Z");
    const weekStart = new Date("2033-01-02T18:30:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: reference });
    const closed = await addEmptyShift("Dashboard Garden", weekStart);
    const programId = closed.program_id;
    const earlier = await addProgramShift(programId, new Date("2033-01-02T17:00:00Z"));
    const partial = await addProgramShift(programId, new Date("2033-01-03T10:00:00Z"), 2);
    const deleted = await addProgramShift(programId, new Date("2033-01-05T09:00:00Z"));
    await addProgramShift(programId, new Date("2033-01-09T18:29:59Z"));
    const next = await addProgramShift(programId, new Date("2033-01-09T18:30:00Z"));
    const archived = await addEmptyShift("Dashboard Archive", new Date("2033-01-04T09:00:00Z"));
    const privateShift = await addEmptyShift("Dashboard Pantry", new Date("2033-01-06T09:00:00Z"));
    const otherVolunteer = await addVolunteer("dashboard-private-member");
    await addProgramMembers(programId, volunteer);
    await addProgramMembers(archived.program_id, volunteer);
    await addProgramMembers(privateShift.program_id, otherVolunteer);
    const sql = getDb();
    await sql`UPDATE public.shifts SET closed_at = ${reference}, closed_by = ${coordinator.id} WHERE id = ${closed.id}`;
    await sql`UPDATE public.shifts SET closed_at = ${weekStart}, closed_by = ${coordinator.id} WHERE id = ${earlier.id}`;
    await sql`UPDATE public.shifts SET deleted_at = ${reference} WHERE id = ${deleted.id}`;
    await sql`UPDATE public.programs SET archived_at = ${reference} WHERE id = ${archived.program_id}`;

    await sql`
      INSERT INTO public.signups (shift_id, volunteer_id, created_by, created_at, status) VALUES
        (${partial.id}, ${volunteer.id}, ${coordinator.id}, ${weekStart}, 'active'),
        (${closed.id}, ${volunteer.id}, ${coordinator.id}, '2033-01-02T18:35:00Z', 'cancelled'),
        (${next.id}, ${volunteer.id}, ${coordinator.id}, '2033-01-02T18:36:00Z', 'active'),
        (${earlier.id}, ${volunteer.id}, ${coordinator.id}, '2032-12-26T18:29:59Z', 'cancelled'),
        (${earlier.id}, ${volunteer.id}, ${coordinator.id}, '2032-11-14T18:30:00Z', 'cancelled'),
        (${earlier.id}, ${volunteer.id}, ${coordinator.id}, '2032-11-14T18:29:59Z', 'cancelled'),
        (${archived.id}, ${volunteer.id}, ${coordinator.id}, ${weekStart}, 'cancelled'),
        (${deleted.id}, ${volunteer.id}, ${coordinator.id}, ${weekStart}, 'cancelled'),
        (${privateShift.id}, ${otherVolunteer.id}, ${coordinator.id}, ${weekStart}, 'active')
    `;

    const path = "/api/dashboard";
    expect((await getDashboard(await sessionRequest(path))).status).toBe(401);
    const coordinatorResponse = await getDashboard(await sessionRequest(path, coordinator));
    expect(coordinatorResponse.status).toBe(200);
    expect(coordinatorResponse.headers.get("Cache-Control")).toBe("no-store");
    const weekStarts = ["2032-11-15", "2032-11-22", "2032-11-29", "2032-12-06", "2032-12-13", "2032-12-20", "2032-12-27", "2033-01-03"];
    const signupSeries = (counts: number[]) => weekStarts.map((start, index) => ({ weekStart: start, signups: counts[index] }));
    const garden = { id: programId, name: "Dashboard Garden", shifts: 3 };
    expect(await coordinatorResponse.json()).toEqual({
      weekStart: "2033-01-03", timeZone: "Asia/Kolkata",
      totals: { shifts: 4, openShifts: 1, signups: 4, closedShifts: 2 },
      byState: { open: 1, partial: 1, filled: 1, past: 0, closed: 1 },
      byProgram: [garden, { id: privateShift.program_id, name: "Dashboard Pantry", shifts: 1 }],
      weeklySignups: signupSeries([1, 0, 0, 0, 0, 1, 0, 4]),
    });
    const forVolunteer = await getDashboard(await sessionRequest(path, volunteer));
    expect(await forVolunteer.json()).toEqual({
      weekStart: "2033-01-03", timeZone: "Asia/Kolkata",
      totals: { shifts: 3, openShifts: 1, signups: 3, closedShifts: 2 },
      byState: { open: 1, partial: 1, filled: 0, past: 0, closed: 1 },
      byProgram: [garden],
      weeklySignups: signupSeries([1, 0, 0, 0, 0, 1, 0, 3]),
    });
    const noMember = await addVolunteer("dashboard-no-membership");
    const empty = await getDashboard(await sessionRequest(path, noMember));
    expect(await empty.json()).toMatchObject({
      totals: { shifts: 0, openShifts: 0, signups: 0, closedShifts: 0 },
      byState: { open: 0, partial: 0, filled: 0, past: 0, closed: 0 },
      byProgram: [],
      weeklySignups: signupSeries([0, 0, 0, 0, 0, 0, 0, 0]),
    });

    const coordinatorSignups = await getDashboardActivity(coordinator, "signups");
    const volunteerSignups = await getDashboardActivity(volunteer, "signups");
    expect(coordinatorSignups.weekStart).toBe("2033-01-03");
    expect(coordinatorSignups.items.map(({ id, count }) => [id, count])).toEqual([
      [closed.id, 1], [partial.id, 1], [privateShift.id, 1], [next.id, 1],
    ]);
    expect(volunteerSignups.items.map(({ id }) => id)).toEqual([closed.id, partial.id, next.id]);
    const volunteerClosures = await getDashboardActivity(volunteer, "closed");
    expect(volunteerClosures.items.map(({ id }) => id)).toEqual([earlier.id, closed.id]);
    expect((await getDashboardActivity(noMember, "signups")).items).toEqual([]);
    expect((await getDashboardActivity(noMember, "closed")).items).toEqual([]);
  });

  test("shows scoped upcoming signups and compatible available shifts on the volunteer dashboard", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2035-03-01T08:00:00Z") });
    const participant = await addVolunteer("personal-dashboard");
    const other = await addVolunteer("personal-dashboard-other");
    const joined = await addEmptyShift("Personal dashboard schedule", new Date("2035-03-01T10:00:00Z"));
    const programId = joined.program_id;
    const backToBack = await addProgramShift(programId, new Date("2035-03-01T11:00:00Z"));
    const later = await addProgramShift(programId, new Date("2035-03-01T16:00:00Z"));
    const nextDay = await addProgramShift(programId, new Date("2035-03-02T10:00:00Z"));
    await addProgramShift(programId, new Date("2035-03-03T10:00:00Z"));
    await addProgramShift(programId, new Date("2035-03-01T10:30:00Z"));
    await addProgramShift(programId, new Date("2035-03-01T07:00:00Z"));
    const full = await addProgramShift(programId, new Date("2035-03-01T09:00:00Z"));
    const archived = await addEmptyShift("Personal dashboard archive", new Date("2035-03-01T12:00:00Z"));
    const exclusive = await addEmptyShift("Personal dashboard private", new Date("2035-03-01T13:00:00Z"));
    await addProgramMembers(programId, participant, other);
    await addProgramMembers(archived.program_id, participant);
    await addProgramMembers(exclusive.program_id, other);
    await createSignup(participant, joined.id);
    await createSignup(other, full.id);
    await setProgramArchived(coordinator, archived.program_id, true);

    const result = await getVolunteerDashboardShifts(participant);
    expect(result.upcoming.map(({ id }) => id)).toEqual([joined.id]);
    expect(result.available.map(({ id }) => id)).toEqual([backToBack.id, later.id, nextDay.id]);
    const noMemberships = await addVolunteer("personal-dashboard-empty");
    await expect(getVolunteerDashboardShifts(noMemberships)).resolves.toEqual({ upcoming: [], available: [] });
    await expect(getVolunteerDashboardShifts(coordinator)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("downloads an upcoming volunteer booking as a scoped, escaped calendar event", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2037-04-01T00:00:00Z") });
    const owner = await addVolunteer("calendar-booked");
    const other = await addVolunteer("calendar-unbooked");
    const shift = await addEmptyShift("Calendar Garden", new Date("2037-04-02T03:30:00Z"));
    await addProgramMembers(shift.program_id, owner, other);
    const location = "Café, north; side\\door\n" + "🍀".repeat(30);
    const sql = getDb();
    await sql`UPDATE public.shifts SET location = ${location} WHERE id = ${shift.id}`;
    const signup = await createSignup(owner, shift.id);
    const path = `/api/shifts/${shift.id}/calendar`;
    const params = { params: Promise.resolve({ shiftId: shift.id }) };
    expect((await getShiftCalendar(await sessionRequest(path), params)).status).toBe(401);
    expect((await getShiftCalendar(await sessionRequest(path, coordinator), params)).status).toBe(403);
    expect((await getShiftCalendar(await sessionRequest(path, other), params)).status).toBe(404);

    const response = await getShiftCalendar(await sessionRequest(path, owner), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(response.headers.get("content-disposition")).toContain("volunteer-shift.ics");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    expect(text.split("\r\n").every(line => Buffer.byteLength(line) <= 75)).toBe(true);
    const lines = text.replaceAll("\r\n ", "").split("\r\n");
    expect(lines).toEqual(expect.arrayContaining([
      `UID:${shift.id}@volunteer-scheduling.invalid`,
      "DTSTART:20370402T033000Z",
      "DTEND:20370402T043000Z",
      "SUMMARY:Calendar Garden",
      "LOCATION:Café\\, north\\; side\\\\door\\n" + "🍀".repeat(30),
    ]));

    await setProgramArchived(coordinator, shift.program_id, true);
    expect((await getShiftCalendar(await sessionRequest(path, owner), params)).status).toBe(404);
    await setProgramArchived(coordinator, shift.program_id, false);
    await cancelSignup(owner, signup.id);
    expect((await getShiftCalendar(await sessionRequest(path, owner), params)).status).toBe(404);
  });

  test("reserves an opening for the first eligible waitlist entry and lets the next person claim after a leave", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2038-05-01T09:00:00Z") });
    const shift = await addEmptyShift("Waitlist queue", new Date("2038-05-02T09:00:00Z"));
    const booked = await addVolunteer("waitlist-booked");
    const first = await addVolunteer("waitlist-first");
    const second = await addVolunteer("waitlist-second");
    const walkIn = await addVolunteer("waitlist-walk-in");
    await addProgramMembers(shift.program_id, booked, first, second, walkIn);
    const search = { programId: shift.program_id };
    await expect(joinWaitlist(first, shift.id)).rejects.toMatchObject({ code: "WAITLIST_UNAVAILABLE" });
    expect((await discoverShifts(first, search)).items).toMatchObject([{ id: shift.id, waitlist: null }]);
    const signup = await createSignup(booked, shift.id);
    expect((await discoverShifts(first, search)).items).toMatchObject([{ id: shift.id, waitlist: "join" }]);
    expect((await discoverShifts(booked, search)).items).toMatchObject([{ id: shift.id, waitlist: null }]);
    const path = `/api/shifts/${shift.id}/waitlist`;
    const params = { params: Promise.resolve({ shiftId: shift.id }) };
    const options = { method: "POST", headers: { Origin: alertOrigin } };
    expect((await postWaitlist(await sessionRequest(path, undefined, options), params)).status).toBe(401);
    expect((await postWaitlist(await sessionRequest(path, coordinator, options), params)).status).toBe(403);
    expect((await postWaitlist(await sessionRequest(path, volunteer, options), params)).status).toBe(403);
    expect((await postWaitlist(await sessionRequest(path, first, options), params)).status).toBe(204);
    await joinWaitlist(second, shift.id);
    await joinWaitlist(first, shift.id);
    await expect(joinWaitlist(booked, shift.id)).rejects.toMatchObject({ code: "ALREADY_SIGNED_UP" });
    expect(await getVolunteerWaitlist(first)).toMatchObject([{ id: shift.id, offered: false }]);
    expect((await discoverShifts(first, search)).items).toMatchObject([{ id: shift.id, waitlist: "queued" }]);

    await cancelSignup(booked, signup.id);
    expect(await getVolunteerWaitlist(first)).toMatchObject([{ id: shift.id, offered: true }]);
    expect(await getVolunteerWaitlist(second)).toMatchObject([{ id: shift.id, offered: false }]);
    expect((await discoverShifts(first, search)).items).toMatchObject([{ id: shift.id, waitlist: "offered" }]);
    expect((await discoverShifts(walkIn, search)).items).toMatchObject([{ id: shift.id, waitlist: "join" }]);
    expect((await getVolunteerDashboardShifts(walkIn)).available).toEqual([]);
    await expect(createSignup(walkIn, shift.id)).rejects.toMatchObject({ code: "WAITLIST_PRIORITY" });
    await expect(createSignup(second, shift.id, { claimWaitlist: true })).rejects.toMatchObject({ code: "WAITLIST_PRIORITY" });

    const leave = () => sessionRequest(path, first, { method: "DELETE", headers: { Origin: alertOrigin } });
    expect((await deleteWaitlist(await leave(), params)).status).toBe(204);
    expect((await deleteWaitlist(await leave(), params)).status).toBe(204);
    await expect(getVolunteerWaitlist(first)).resolves.toEqual([]);
    expect(await getVolunteerWaitlist(second)).toMatchObject([{ id: shift.id, offered: true }]);
    await expect(createSignup(second, shift.id, { claimWaitlist: true })).resolves.toMatchObject({ volunteer_id: second.id });
    await expect(getVolunteerWaitlist(second)).resolves.toEqual([]);
    expect((await getShiftDetails(second, shift.id)).shift.state).toBe("filled");
  });

  test("skips overlapping waitlist volunteers, clears removed members and preserves coordinator assignment", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2038-06-01T09:00:00Z") });
    const start = new Date("2038-06-02T09:00:00Z");
    const shift = await addEmptyShift("Waitlist coverage", start);
    const overlap = await addEmptyShift("Waitlist conflict in another program", start);
    const booked = await addVolunteer("Waitlist coverage booked");
    const conflicting = await addVolunteer("Waitlist coverage conflicting");
    const removed = await addVolunteer("Waitlist coverage removed");
    const eligible = await addVolunteer("Waitlist coverage eligible");
    const replacement = await addVolunteer("Waitlist coverage replacement");
    await addProgramMembers(shift.program_id, booked, conflicting, removed, eligible, replacement);
    await addProgramMembers(overlap.program_id, conflicting);
    const original = await createSignup(booked, shift.id);
    await joinWaitlist(conflicting, shift.id);
    await joinWaitlist(removed, shift.id);
    await joinWaitlist(eligible, shift.id);
    await createSignup(conflicting, overlap.id);
    await removeMember(coordinator, shift.program_id, { userId: removed.id });
    await addProgramMembers(shift.program_id, removed);
    await cancelSignup(booked, original.id);
    expect(await getVolunteerWaitlist(conflicting)).toMatchObject([{ id: shift.id, offered: false }]);
    await expect(getVolunteerWaitlist(removed)).resolves.toEqual([]);
    expect(await getVolunteerWaitlist(eligible)).toMatchObject([{ id: shift.id, offered: true }]);
    await setProgramArchived(coordinator, shift.program_id, true);
    await expect(getVolunteerWaitlist(eligible)).resolves.toEqual([]);
    await expect(createSignup(eligible, shift.id, { claimWaitlist: true })).rejects.toMatchObject({ code: "PROGRAM_ARCHIVED" });
    await setProgramArchived(coordinator, shift.program_id, false);
    const manual = await createSignup(coordinator, shift.id, { volunteerId: replacement.id });
    await expect(createSignup(eligible, shift.id, { claimWaitlist: true })).rejects.toMatchObject({ code: "SHIFT_FULL" });
    await cancelSignup(coordinator, manual.id);
    vi.setSystemTime(start);
    await expect(getVolunteerWaitlist(eligible)).resolves.toEqual([]);
    await expect(createSignup(eligible, shift.id, { claimWaitlist: true })).rejects.toMatchObject({ code: "WAITLIST_UNAVAILABLE" });
  });

  test("keeps row-level security enabled on project tables and applies it through the shift views", async () => {
    const sql = getDb();
    const tables = await sql<{ name: string; rls: boolean }[]>`
      SELECT tables.relname AS name, tables.relrowsecurity AS rls
      FROM pg_catalog.pg_class AS tables
      JOIN pg_catalog.pg_namespace AS schemas ON schemas.oid = tables.relnamespace
      WHERE schemas.nspname = 'public' AND tables.relkind IN ('r', 'p')
      ORDER BY tables.relname
    `;
    const projectTables = [
      "alert_dismissals", "login_attempts", "program_members", "programs", "schema_migrations",
      "shift_events", "shift_waitlist", "shifts", "signups", "users",
    ];
    expect(tables.map(({ name }) => name)).toEqual(expect.arrayContaining(projectTables));
    expect(tables.filter(({ rls }) => !rls)).toEqual([]);
    expect(await sql`SELECT tablename, policyname FROM pg_catalog.pg_policies WHERE schemaname = 'public'`).toEqual([]);

    const views = await sql<{ security_invoker: boolean }[]>`
      SELECT coalesce('security_invoker=true' = ANY(reloptions), false) AS security_invoker
      FROM pg_catalog.pg_class
      WHERE oid IN ('public.shift_status'::regclass, 'public.shift_waitlist_priority'::regclass)
    `;
    expect(views).toEqual([{ security_invoker: true }, { security_invoker: true }]);
  });
});
