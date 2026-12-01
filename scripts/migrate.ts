import { readFile, readdir } from "node:fs/promises";
import { connectDatabase } from "../src/server/db.ts";

async function migrate() {
  const directory = new URL("../db/migrations/", import.meta.url);
  const entries = await readdir(directory, { withFileTypes: true });
  const filenames = entries
    .filter((entry) => entry.isFile() && /^\d{4}_[a-z0-9_-]+\.sql$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();

  if (filenames.length === 0) {
    throw new Error("No numbered SQL migrations found.");
  }

  const sql = connectDatabase("DIRECT_URL");
  try {
    const applied = await sql.begin("isolation level read committed", async (transaction) => {
      // Serialize runners before reading or creating the migration history.
      await transaction`SELECT pg_advisory_xact_lock(hashtext('volunteer_scheduling_migrations'))`;
      await transaction`
        CREATE TABLE IF NOT EXISTS public.schema_migrations (
          filename text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await transaction`ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY`;

      const history = await transaction<{ filename: string }[]>`
        SELECT filename FROM public.schema_migrations
      `;
      const recorded = new Set(history.map(({ filename }) => filename));
      const pending = filenames.filter((filename) => !recorded.has(filename));

      for (const filename of pending) {
        const migration = await readFile(new URL(filename, directory), "utf8");
        try {
          await transaction.unsafe(migration).simple();
        } catch (error) {
          const message = error instanceof Error ? error.message : "Unknown database error.";
          throw new Error(`Migration ${filename} failed. ${message}`, { cause: error });
        }
        await transaction`INSERT INTO public.schema_migrations (filename) VALUES (${filename})`;
      }

      return pending;
    });

    for (const filename of applied) {
      console.log(`Applied ${filename}`);
    }
    if (applied.length === 0) console.log("No pending migrations.");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

migrate().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Migration failed.");
  process.exitCode = 1;
});
