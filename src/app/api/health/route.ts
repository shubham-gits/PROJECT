import { randomUUID } from "node:crypto";

import { getDb } from "@/server/db";
import { errorResponse } from "@/server/errors";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    const sql = getDb();
    await sql`SELECT 1`;

    return Response.json(
      { status: "ok", commit: process.env.VERCEL_GIT_COMMIT_SHA || "local" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const requestId = randomUUID();
    const code = error instanceof Error && "code" in error ? error.code : undefined;

    console.error("Database health check failed.", {
      requestId,
      code: typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : undefined,
    });

    const response = errorResponse(error);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Request-Id", requestId);
    return response;
  }
}
