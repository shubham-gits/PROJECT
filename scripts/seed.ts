import { hash } from "bcryptjs";

import { passwordCost, registrationInput } from "../src/server/auth/credentials.ts";
import { connectDatabase } from "../src/server/db.ts";

async function seed() {
  const coordinators = [
    { name: "Coordinator One", email: "coordinator1@example.com", passwordKey: "SEED_COORDINATOR_1_PASSWORD" },
    { name: "Coordinator Two", email: "coordinator2@example.com", passwordKey: "SEED_COORDINATOR_2_PASSWORD" },
  ];
  const accounts = coordinators.map(({ name, email, passwordKey }) => {
    const account = registrationInput.safeParse({ name, email, password: process.env[passwordKey] });
    if (!account.success) {
      throw new Error(`Set ${passwordKey} to a password of at least 8 characters and at most 72 bytes.`);
    }
    return account.data;
  });
  const hashed = await Promise.all(accounts.map(async ({ name, email, password }) => ({
    name, email, passwordHash: await hash(password, passwordCost),
  })));

  const sql = connectDatabase("DIRECT_URL");
  try {
    await sql.begin(async (transaction) => {
      for (const { name, email, passwordHash } of hashed) {
        const [created] = await transaction`
          INSERT INTO public.users (name, email, password_hash, role)
          VALUES (${name}, ${email}, ${passwordHash}, 'coordinator')
          ON CONFLICT (email) DO NOTHING
          RETURNING id
        `;
        if (created) continue;

        const [existing] = await transaction<{ role: string }[]>`
          SELECT role FROM public.users WHERE email = ${email}
        `;
        if (existing?.role !== "coordinator") {
          throw new Error(`Seed email ${email} is already in use by a volunteer.`);
        }
      }
    });
    console.log("Both coordinator accounts are ready.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Coordinator seeding failed.");
  process.exitCode = 1;
});
