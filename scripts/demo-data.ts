import { createHash } from "node:crypto";
import type postgres from "postgres";

import { now, organizationTimeZone } from "../src/server/clock.ts";
import { readShiftState, recordShiftStateChange, type ShiftState } from "../src/server/shifts.ts";

const names = [
  "Maya Patel", "Arjun Rao", "Neha Shah", "Isha Mehta", "Dev Kumar", "Riya Singh",
  "Kabir Desai", "Ananya Joshi", "Omar Khan", "Saira Ali", "Nikhil Verma", "Tara Das",
];
export const demoVolunteers = names.map((name, index) => ({ name, email: `volunteer${index + 1}@example.com` }));

const programs = {
  pantry: { name: "Riverside Food Pantry", description: "Pack groceries and help neighbours collect their weekly orders.", members: [1, 2, 3, 4, 5, 9] },
  trails: { name: "Creek Trail Care", description: "Keep the creek paths clear and record places that need repairs.", members: [1, 4, 6, 7, 8, 10] },
  study: { name: "After-School Study Club", description: "Help students with reading, maths and homework.", members: [2, 3, 6, 9, 11, 12] },
  coats: { name: "Winter Coat Drive", description: "Sort donated winter clothing and prepare collection tables.", members: [1, 3, 10, 12] },
};

type DemoShift = {
  program: keyof typeof programs;
  day: number;
  start: string;
  location: string;
  headcount: number;
  volunteers?: number[];
  cancelledVolunteer?: number;
  close?: "afterShift" | "today";
  dismissed?: boolean;
  note?: string;
};

const shifts: DemoShift[] = [
  { program: "study", day: -43, start: "15:00", location: "Library reading room", headcount: 2, volunteers: [11, 12], close: "afterShift" },
  { program: "trails", day: -30, start: "07:30", location: "Creek footbridge", headcount: 2, volunteers: [6, 8], close: "afterShift" },
  { program: "pantry", day: -15, start: "10:00", location: "Pantry packing tables", headcount: 2, volunteers: [3], close: "afterShift" },
  { program: "coats", day: -12, start: "11:00", location: "Community hall", headcount: 2, volunteers: [3, 10], close: "afterShift" },
  { program: "study", day: -4, start: "14:30", location: "Homework room", headcount: 3, volunteers: [9] },
  { program: "trails", day: -2, start: "08:45", location: "Park tool shed", headcount: 2 },
  { program: "pantry", day: -1, start: "14:00", location: "Pantry collection desk", headcount: 2, volunteers: [1, 2], close: "today" },
  { program: "pantry", day: 1, start: "09:30", location: "Grocery sorting room", headcount: 3, cancelledVolunteer: 3 },
  { program: "pantry", day: 1, start: "13:00", location: "Riverside pickup desk", headcount: 3, volunteers: [2], note: "Arrange the grocery bags by pickup window before the doors open." },
  { program: "study", day: 1, start: "16:30", location: "Library study tables", headcount: 3, volunteers: [12] },
  { program: "trails", day: 2, start: "08:00", location: "North trail entrance", headcount: 2, volunteers: [1, 4] },
  { program: "pantry", day: 2, start: "11:00", location: "Pantry packing team", headcount: 1, volunteers: [3] },
  { program: "study", day: 2, start: "17:30", location: "Community classroom", headcount: 3, volunteers: [11], dismissed: true },
  { program: "pantry", day: 3, start: "10:30", location: "Donation intake desk", headcount: 2, dismissed: true },
  { program: "trails", day: 3, start: "11:00", location: "Creek trail kiosk", headcount: 2 },
  { program: "trails", day: 6, start: "08:00", location: "Trailhead equipment check", headcount: 3, volunteers: [6] },
  { program: "pantry", day: 6, start: "10:30", location: "Pantry stock rotation", headcount: 3, volunteers: [1] },
  { program: "trails", day: 9, start: "08:30", location: "Creek path cleanup", headcount: 3 },
  { program: "pantry", day: 11, start: "09:45", location: "Produce packing station", headcount: 2, volunteers: [1] },
  { program: "trails", day: 14, start: "09:00", location: "Trail sign repairs", headcount: 2, volunteers: [1, 4] },
  { program: "pantry", day: 14, start: "14:00", location: "Community pickup tables", headcount: 3, volunteers: [2] },
];

const dayMilliseconds = 86_400_000;

function demoId(key: string): string {
  const hex = createHash("sha256").update(`volunteer-scheduling-demo:${key}`).digest("hex");
  // Keep stable IDs in the application’s UUID format.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

type SeedEvent = {
  actorId: string;
  type: "created" | "signup" | "cancellation" | "closed" | "note";
  at: Date;
  volunteerId?: string;
  signupId?: string;
  note?: string;
};

async function seedEvent(sql: postgres.TransactionSql, shiftId: string, event: SeedEvent) {
  await sql`
    INSERT INTO public.shift_events (shift_id, type, actor_id, created_at, volunteer_id, signup_id, note)
    VALUES (${shiftId}, ${event.type}, ${event.actorId}, ${event.at},
            ${event.volunteerId ?? null}, ${event.signupId ?? null}, ${event.note ?? null})
  `;
}

async function seedShifts(sql: postgres.TransactionSql, coordinatorId: string, volunteerIds: string[], reference: Date) {
  const zone = organizationTimeZone();
  for (const fixture of shifts) {
    const programId = demoId(`program:${fixture.program}`);
    const [slot] = await sql<{ day: string; starts_at: Date }[]>`
      SELECT to_char(day, 'YYYY-MM-DD') AS day,
             (day + ${fixture.start}::text::time) AT TIME ZONE ${zone} AS starts_at
      FROM (SELECT (${reference}::timestamptz AT TIME ZONE ${zone})::date + ${fixture.day}::int AS day) AS local_slot
    `;
    const id = demoId(`shift:${fixture.program}:${slot.day}:${fixture.start}`);
    const createdAt = new Date(slot.starts_at.getTime() - 7 * dayMilliseconds);
    const [shift] = await sql<{ ends_at: Date }[]>`
      INSERT INTO public.shifts (
        id, program_id, starts_at, ends_at, duration_minutes, location, required_headcount, created_by, created_at, updated_at
      )
      VALUES (${id}, ${programId}, ${slot.starts_at}, ${slot.starts_at}::timestamptz + interval '90 minutes', 90,
              ${fixture.location}, ${fixture.headcount}, ${coordinatorId}, ${createdAt}, ${createdAt})
      ON CONFLICT DO NOTHING RETURNING ends_at
    `;
    if (!shift) continue;

    await seedEvent(sql, id, { type: "created", actorId: coordinatorId, at: createdAt });
    let state: ShiftState = "open";
    const signupAt = Math.min(reference.getTime(), slot.starts_at.getTime()) - 60_000;
    const volunteers = fixture.volunteers ?? [];
    const roster = fixture.cancelledVolunteer ? [fixture.cancelledVolunteer, ...volunteers] : volunteers;
    for (const [index, volunteer] of roster.entries()) {
      const volunteerId = volunteerIds[volunteer - 1];
      const at = new Date(signupAt + index * 1000);
      const [signup] = await sql<{ id: string }[]>`
        INSERT INTO public.signups (shift_id, volunteer_id, created_by, created_at)
        SELECT ${id}::uuid, members.user_id, members.user_id, ${at}::timestamptz
        FROM public.program_members AS members WHERE program_id = ${programId} AND user_id = ${volunteerId}
        FOR KEY SHARE OF members
        ON CONFLICT DO NOTHING RETURNING id
      `;
      if (!signup) continue;

      const event = { actorId: volunteerId, volunteerId, signupId: signup.id };
      const afterSignup = (await readShiftState(sql, id)).state;
      await seedEvent(sql, id, { ...event, type: "signup", at });
      await recordShiftStateChange(sql, { ...event, shiftId: id, from: state, to: afterSignup, changedAt: at });
      state = afterSignup;

      if (volunteer === fixture.cancelledVolunteer) {
        const cancelledAt = new Date(at.getTime() + 500);
        await sql`
          UPDATE public.signups SET status = 'cancelled', cancelled_at = ${cancelledAt}, cancelled_by = ${volunteerId}
          WHERE id = ${signup.id}
        `;
        const afterCancellation = (await readShiftState(sql, id)).state;
        await seedEvent(sql, id, { ...event, type: "cancellation", at: cancelledAt });
        await recordShiftStateChange(sql, { ...event, shiftId: id, from: state, to: afterCancellation, changedAt: cancelledAt });
        state = afterCancellation;
      }
    }

    if (fixture.close) {
      const closedAt = fixture.close === "today" ? reference : shift.ends_at;
      await sql`
        UPDATE public.shifts SET closed_at = ${closedAt}, closed_by = ${coordinatorId}, updated_at = ${closedAt} WHERE id = ${id}
      `;
      await seedEvent(sql, id, { type: "closed", actorId: coordinatorId, at: closedAt });
      await recordShiftStateChange(sql, { shiftId: id, actorId: coordinatorId, from: state, to: "closed", changedAt: closedAt });
    }
    if (fixture.note) await seedEvent(sql, id, { type: "note", actorId: coordinatorId, at: reference, note: fixture.note });
    if (fixture.dismissed) {
      await sql`
        INSERT INTO public.alert_dismissals (shift_id, dismissed_by, dismissed_at) VALUES (${id}, ${coordinatorId}, ${reference})
      `;
    }
  }
}

export async function seedDemoData(sql: postgres.TransactionSql, coordinatorId: string, volunteerIds: string[]) {
  const reference = now();
  const createdAt = new Date(reference.getTime() - 56 * dayMilliseconds);
  for (const [key, program] of Object.entries(programs)) {
    const id = demoId(`program:${key}`);
    const archivedAt = key === "coats" ? new Date(reference.getTime() - 7 * dayMilliseconds) : null;
    const [inserted] = await sql`
      INSERT INTO public.programs (id, name, description, created_by, created_at, updated_at, archived_at)
      VALUES (${id}, ${program.name}, ${program.description}, ${coordinatorId}, ${createdAt}, ${archivedAt ?? createdAt}, ${archivedAt})
      ON CONFLICT (id) DO NOTHING RETURNING id
    `;
    if (!inserted) continue;

    await sql`INSERT INTO public.program_members ${sql(program.members.map((member) => ({
      program_id: id, user_id: volunteerIds[member - 1], added_by: coordinatorId, created_at: createdAt,
    })))}`;
  }
  await seedShifts(sql, coordinatorId, volunteerIds, reference);
}
