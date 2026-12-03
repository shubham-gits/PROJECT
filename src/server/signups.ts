import postgres from "postgres";
import { z } from "zod";

import type { Account } from "./auth/access.ts";
import { now } from "./clock.ts";
import { tx } from "./db.ts";
import { DomainError } from "./errors.ts";
import { lockShift, readShiftState, recordShiftStateChange, requireShiftId, resetUnderstaffedDismissal } from "./shifts.ts";
import { validateInput } from "./validation.ts";
import { readWaitlistAvailability } from "./waitlist.ts";

type Signup = {
  id: string;
  shift_id: string;
  volunteer_id: string;
  status: "active";
  created_by: string;
  created_at: Date;
};

const signupInput = z.strictObject({
  volunteerId: z.uuid("Select a volunteer.").optional(),
  claimWaitlist: z.literal(true).optional(),
});
const cancelInput = z.strictObject({}).optional();
const signupIdInput = z.uuid();

export async function createSignup(actor: Account, id: string, input: unknown = {}): Promise<Signup> {
  const shiftId = requireShiftId(id);
  const { volunteerId: requestedVolunteer, claimWaitlist } = validateInput(signupInput, input);
  if (claimWaitlist && actor.role !== "volunteer") throw new DomainError("FORBIDDEN");
  if (actor.role === "volunteer" && requestedVolunteer && requestedVolunteer.toLowerCase() !== actor.id) {
    throw new DomainError("FORBIDDEN", "Volunteers can only sign themselves up.");
  }
  const volunteerId = actor.role === "volunteer" ? actor.id : requestedVolunteer;
  if (!volunteerId) {
    throw new DomainError("VALIDATION", "Select a volunteer to sign up.", {
      volunteerId: ["Select a volunteer to sign up."],
    });
  }

  try {
    return await tx(async (sql) => {
      const shift = await lockShift(sql, shiftId);

      // Keep the membership stable until the signup commits so removal can recheck active signups.
      const [member] = await sql`
        SELECT memberships.user_id
        FROM public.program_members AS memberships
        JOIN public.users AS volunteers ON volunteers.id = memberships.user_id
        WHERE memberships.program_id = ${shift.program_id} AND memberships.user_id = ${volunteerId}
          AND volunteers.role = 'volunteer'
        FOR KEY SHARE OF memberships
        FOR SHARE OF volunteers
      `;
      if (!member) throw new DomainError("NOT_A_MEMBER");
      if (shift.closed_at) throw new DomainError("SHIFT_CLOSED");

      const [program] = await sql<{ archived_at: Date | null }[]>`
        SELECT archived_at FROM public.programs WHERE id = ${shift.program_id} FOR SHARE
      `;
      if (program.archived_at) throw new DomainError("PROGRAM_ARCHIVED");

      const [duplicate] = await sql`
        SELECT id FROM public.signups
        WHERE shift_id = ${shiftId} AND volunteer_id = ${volunteerId} AND status = 'active'
      `;
      if (duplicate) throw new DomainError("ALREADY_SIGNED_UP");

      const createdAt = now();
      if (claimWaitlist && shift.starts_at <= createdAt) throw new DomainError("WAITLIST_UNAVAILABLE");
      if (actor.role === "volunteer" && shift.ends_at <= createdAt) throw new DomainError("SHIFT_ENDED");

      const before = await readShiftState(sql, shiftId);
      if (before.count >= shift.required_headcount) {
        throw new DomainError("SHIFT_FULL", `This shift is full. ${before.count} of ${shift.required_headcount} spots are taken.`);
      }

      if (actor.role === "volunteer" && shift.starts_at > createdAt) {
        const availability = await readWaitlistAvailability(sql, shiftId, volunteerId, shift.required_headcount - before.count);
        if (claimWaitlist && !availability.offered) {
          throw new DomainError("WAITLIST_PRIORITY", "Your waitlist offer is no longer available. Check the current openings.");
        }
        if (!availability.publicSpace && !availability.offered) throw new DomainError("WAITLIST_PRIORITY");
      }

      const [signup] = await sql<Signup[]>`
        INSERT INTO public.signups (shift_id, volunteer_id, created_by, created_at)
        VALUES (${shiftId}, ${volunteerId}, ${actor.id}, ${createdAt})
        RETURNING id, shift_id, volunteer_id, status, created_by, created_at
      `;
      await sql`DELETE FROM public.shift_waitlist WHERE shift_id = ${shiftId} AND volunteer_id = ${volunteerId}`;
      await sql`
        INSERT INTO public.shift_events (shift_id, type, actor_id, volunteer_id, signup_id, created_at)
        VALUES (${shiftId}, 'signup', ${actor.id}, ${volunteerId}, ${signup.id}, ${createdAt})
      `;
      const { state } = await readShiftState(sql, shiftId);
      await recordShiftStateChange(sql, {
        shiftId, actorId: actor.id, volunteerId, signupId: signup.id,
        from: before.state, to: state, changedAt: createdAt,
      });
      return signup;
    });
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      if (error.code === "23P01" && error.constraint_name === "no_overlap") {
        throw new DomainError("OVERLAP");
      }
      if (error.code === "23505" && error.constraint_name === "one_active_signup") {
        throw new DomainError("ALREADY_SIGNED_UP");
      }
    }
    throw error;
  }
}

export async function cancelSignup(actor: Account, id: string, input?: unknown): Promise<void> {
  const target = signupIdInput.safeParse(id);
  if (!target.success) throw new DomainError("NOT_FOUND");
  const signupId = target.data;
  validateInput(cancelInput, input);

  await tx(async (sql) => {
    const [signup] = await sql<Pick<Signup, "shift_id" | "volunteer_id">[]>`
      SELECT shift_id, volunteer_id FROM public.signups WHERE id = ${signupId}
    `;
    if (!signup) throw new DomainError("NOT_FOUND");
    if (actor.role === "volunteer" && signup.volunteer_id !== actor.id) {
      throw new DomainError("FORBIDDEN", "Volunteers can only cancel their own signups.");
    }
    const shift = await lockShift(sql, signup.shift_id);
    if (shift.closed_at) throw new DomainError("SHIFT_CLOSED");

    const before = await readShiftState(sql, shift.id);
    const cancelledAt = now();
    const [cancelled] = await sql`
      UPDATE public.signups SET status = 'cancelled', cancelled_by = ${actor.id}, cancelled_at = ${cancelledAt}
      WHERE id = ${signupId} AND status = 'active'
      RETURNING id
    `;
    if (!cancelled) throw new DomainError("ALREADY_CANCELLED");
    await sql`
      INSERT INTO public.shift_events (shift_id, type, actor_id, volunteer_id, signup_id, created_at)
      VALUES (${shift.id}, 'cancellation', ${actor.id}, ${signup.volunteer_id}, ${signupId}, ${cancelledAt})
    `;
    const { state } = await readShiftState(sql, shift.id);
    await recordShiftStateChange(sql, {
      shiftId: shift.id, actorId: actor.id, volunteerId: signup.volunteer_id, signupId,
      from: before.state, to: state, changedAt: cancelledAt,
    });
    if (before.state === "filled" && (state === "open" || state === "partial")) {
      await resetUnderstaffedDismissal(sql, shift, cancelledAt);
    }
  });
}
