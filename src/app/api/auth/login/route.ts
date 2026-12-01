import { NextResponse } from "next/server";

import { authResponse, readAuthInput } from "@/server/auth/http";
import { login } from "@/server/auth/login";
import { setSession } from "@/server/auth/session";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return authResponse(request, async () => {
    const user = await login(await readAuthInput(request));
    const response = NextResponse.json({ user });
    await setSession(response, user.id);
    return response;
  });
}
