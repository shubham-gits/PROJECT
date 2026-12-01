import { NextResponse } from "next/server";

import { apiResponse, readJson } from "@/server/http";
import { login } from "@/server/auth/login";
import { setSession } from "@/server/auth/session";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await login(await readJson(request));
    const response = NextResponse.json({ user });
    await setSession(response, user.id);
    return response;
  });
}
