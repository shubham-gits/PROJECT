import { randomUUID } from "node:crypto";

import { DomainError, errorResponse } from "./errors.ts";
import { requireSameOrigin } from "./auth/access.ts";

export async function apiResponse(request: Request, handler: () => Response | Promise<Response>): Promise<Response> {
  let response: Response;
  try {
    if (request.method !== "GET") requireSameOrigin(request);
    response = await handler();
  } catch (error) {
    response = errorResponse(error);
    if (!(error instanceof DomainError)) {
      const requestId = randomUUID();
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      console.error("API request failed.", {
        requestId,
        code: typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : undefined,
      });
      response.headers.set("X-Request-Id", requestId);
    }
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function readJson(request: Request, { allowEmpty = false } = {}): Promise<unknown> {
  try {
    if (!allowEmpty) return await request.json();
    const body = await request.text();
    return body === "" ? undefined : JSON.parse(body);
  } catch {
    throw new DomainError("VALIDATION", "Enter a valid JSON request body.");
  }
}
