import { hash, truncates } from "bcryptjs";
import { z } from "zod";

import { getDb } from "../db.ts";
import { DomainError } from "../errors.ts";

const registrationSchema = z.strictObject({
  email: z.string().trim().max(254).pipe(z.email("Enter a valid email address.")),
  name: z.string().trim().min(1, "Enter your name.").max(100, "Use a name up to 100 characters."),
  password: z.string().min(8, "Use at least 8 characters.").refine(
    (password) => !truncates(password),
    "Use a password that fits within 72 bytes.",
  ),
});

type RegisteredVolunteer = {
  id: string;
  email: string;
  name: string;
  role: "volunteer";
};

export async function registerVolunteer(input: unknown): Promise<RegisteredVolunteer> {
  const registration = registrationSchema.safeParse(input);
  if (!registration.success) {
    const { fieldErrors } = z.flattenError(registration.error);
    throw new DomainError("VALIDATION", undefined, fieldErrors);
  }

  const { email, name, password } = registration.data;
  const passwordHash = await hash(password, 12);
  const sql = getDb();

  const [volunteer] = await sql<RegisteredVolunteer[]>`
    INSERT INTO public.users (email, name, password_hash, role)
    VALUES (${email}, ${name}, ${passwordHash}, 'volunteer')
    ON CONFLICT (email) DO NOTHING
    RETURNING id, email, name, role
  `;

  if (!volunteer) throw new DomainError("EMAIL_IN_USE");
  return volunteer;
};
