import { hash } from "bcryptjs";

import { passwordCost, registrationInput } from "../src/server/auth/credentials.ts";
import { connectDatabase } from "../src/server/db.ts";
import { demoVolunteers, seedDemoData } from "./demo-data.ts";

async function seed() {
  const coordinators = [
    { name: "Coordinator One", email: "coordinator1@example.com", role: "coordinator", passwordKey: "SEED_COORDINATOR_1_PASSWORD" },
    { name: "Coordinator Two", email: "coordinator2@example.com", role: "coordinator", passwordKey: "SEED_COORDINATOR_2_PASSWORD" },
  ];
  const volunteerPasswordKey = "SEED_VOLUNTEER_PASSWORD";
  const includeDemo = Boolean(process.env[volunteerPasswordKey]);
  const volunteers = includeDemo
    ? demoVolunteers.map((account) => ({ ...account, role: "volunteer", passwordKey: volunteerPasswordKey }))
    : [];
  const accounts = [...coordinators, ...volunteers].map(({ name, email, role, passwordKey }) => {
    const account = registrationInput.safeParse({ name, email, password: process.env[passwordKey] });
    if (!account.success) {
      throw new Error(`Set ${passwordKey} to a password of at least 8 characters and at most 72 bytes.`);
    }
    return { ...account.data, role };
  });
  const hashed = await Promise.all(accounts.map(async ({ name, email, password, role }) => ({
    name, email, role, passwordHash: await hash(password, passwordCost),
  })));

  const sql = connectDatabase("DIRECT_URL");
  try {
    await sql.begin(async (transaction) => {
      const userIds: string[] = [];
      for (const { name, email, role, passwordHash } of hashed) {
        const [created] = await transaction<{ id: string }[]>`
          INSERT INTO public.users (name, email, password_hash, role)
          VALUES (${name}, ${email}, ${passwordHash}, ${role})
          ON CONFLICT (email) DO NOTHING
          RETURNING id
        `;
        if (created) {
          userIds.push(created.id);
        } else {
          const [existing] = await transaction<{ id: string; role: string }[]>`
            SELECT id, role FROM public.users WHERE email = ${email}
          `;
          if (existing?.role !== role) throw new Error(`Seed email ${email} is already in use by a different role.`);
          userIds.push(existing.id);
        }
      }
      if (includeDemo) await seedDemoData(transaction, userIds[0], userIds.slice(coordinators.length));
    });
    console.log(includeDemo
      ? "Coordinator accounts and demo data are ready."
      : "Both coordinator accounts are ready. Set SEED_VOLUNTEER_PASSWORD to include the demo data.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seeding failed.");
  process.exitCode = 1;
});
