import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

let client: postgres.Sql | undefined;

export function connectDatabase(variable: "DATABASE_URL" | "DIRECT_URL"): postgres.Sql {
  const connectionString = process.env[variable];
  if (!connectionString) {
    throw new Error(`${variable} is required.`);
  }

  const url = URL.parse(connectionString);
  if (!url || !url.hostname || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error(`${variable} must be a PostgreSQL connection URL.`);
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
  return postgres(connectionString, ssl ? { ...options, ssl } : options);
}

export function getDb(): postgres.Sql {
  client ??= connectDatabase("DATABASE_URL");
  return client;
}

export function tx<T>(operation: (sql: postgres.TransactionSql) => Promise<T>) {
  return getDb().begin("isolation level read committed", operation);
}
