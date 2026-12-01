import { hash } from "bcryptjs";
import { z } from "zod";

import { getDb } from "../db.ts";
import { DomainError } from "../errors.ts";
import type { Account } from "./access.ts";
import { passwordCost, registrationInput } from "./credentials.ts";

type RegisteredVolunteer = Account & { role: "volunteer" };

export async function registerVolunteer(input: unknown): Promise<RegisteredVolunteer> {
  const registration = registrationInput.safeParse(input);
  if (!registration.success) {
    const { fieldErrors } = z.flattenError(registration.error);
    throw new DomainError("VALIDATION", undefined, fieldErrors);
  }

  const { email, name, password } = registration.data;
  const passwordHash = await hash(password, passwordCost);
  const sql = getDb();

  const [volunteer] = await sql<RegisteredVolunteer[]>`
    INSERT INTO public.users (email, name, password_hash, role)
    VALUES (${email}, ${name}, ${passwordHash}, 'volunteer')
    ON CONFLICT (email) DO NOTHING
    RETURNING id, email, name, role
  `;

  if (!volunteer) throw new DomainError("EMAIL_IN_USE");
  return volunteer;
}
