import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

let client: postgres.Sql | undefined;

export function getDb(): postgres.Sql {
  if (client) return client;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required.");
  }

  const url = URL.parse(connectionString);
  if (!url || !url.hostname || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }

  const isSupabase =
    url.hostname.endsWith(".pooler.supabase.com") ||
    /^db\.[a-z0-9]+\.supabase\.co$/.test(url.hostname);

  // Supabase publishes this root CA separately from Node's default trust store.
  const ssl = isSupabase
    ? {
        ca: readFileSync(join(process.cwd(), "src/server/supabase-root-ca.crt"), "utf8"),
        rejectUnauthorized: true,
      }
    : undefined;

  const options = { max: 1, prepare: false };
  client = postgres(connectionString, ssl ? { ...options, ssl } : options);
  return client;
}

export function tx<T>(operation: (sql: postgres.TransactionSql) => Promise<T>) {
  return getDb().begin("isolation level read committed", operation);
}
