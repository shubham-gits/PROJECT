import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import type { Account } from "@/server/auth/access";
import { getDb } from "@/server/db";
import { createShift, deleteShift, updateShift } from "@/server/shifts";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const run = promisify(execFile);

describe.skipIf(!testDatabaseUrl)("Shift management with PostgreSQL", () => {
  const databaseName = "shifts_" + randomUUID().replaceAll("-", "");
  let parent: postgres.Sql | undefined;
  let databaseCreated = false;
  let db: postgres.Sql | undefined;
  let coordinator: Account;
  let volunteerId: string;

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
    const [volunteer] = await db<{ id: string }[]>`
      INSERT INTO public.users (email, name, password_hash, role)
      VALUES ('volunteer@example.invalid', 'Volunteer', 'test fixture', 'volunteer')
      RETURNING id
    `;
    volunteerId = volunteer.id;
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

  async function addShift(name: string, startsAt: Date) {
    const sql = getDb();
    const [program] = await sql<{ id: string }[]>`
      INSERT INTO public.programs (name, description, created_by)
      VALUES (${name}, 'Fixture', ${coordinator.id}) RETURNING id
    `;
    const [shift] = await sql<{ id: string }[]>`
      INSERT INTO public.shifts (program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by)
      VALUES (${program.id}, ${startsAt}, ${startsAt}::timestamptz + interval '1 hour', 60, 'Fixture', 1, ${coordinator.id})
      RETURNING id
    `;
    await sql`
      INSERT INTO public.signups (shift_id, volunteer_id, created_by)
      VALUES (${shift.id}, ${volunteerId}, ${coordinator.id})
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
      VALUES (${shift}, ${volunteerId}, ${coordinator.id}, 'cancelled', ${coordinator.id}, ${previousCancellation})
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
      { type: "cancellation", actor_id: coordinator.id, volunteer_id: volunteerId, signup_id: active.id, created_at: deletedAt },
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
});
