import { randomUUID } from "node:crypto";

import { DomainError, errorResponse } from "../errors.ts";
import { requireSameOrigin } from "./access.ts";

export async function authResponse(request: Request, handler: () => Response | Promise<Response>): Promise<Response> {
  let response: Response;
  try {
    if (request.method !== "GET") requireSameOrigin(request);
    response = await handler();
  } catch (error) {
    response = errorResponse(error);
    if (!(error instanceof DomainError)) {
      const requestId = randomUUID();
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      console.error("Auth request failed.", {
        requestId,
        code: typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : undefined,
      });
      response.headers.set("X-Request-Id", requestId);
    }
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function readAuthInput(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new DomainError("VALIDATION", "Enter a valid JSON request body.");
  }
}
