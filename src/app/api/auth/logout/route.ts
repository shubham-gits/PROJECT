import { NextResponse } from "next/server";

import { authResponse } from "@/server/auth/http";
import { clearSession } from "@/server/auth/session";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return authResponse(request, () => {
    const response = new NextResponse(null, { status: 204 });
    clearSession(response);
    return response;
  });
}
