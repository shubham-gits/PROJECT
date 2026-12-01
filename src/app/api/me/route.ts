import { NextResponse, type NextRequest } from "next/server";

import { requireUser } from "@/server/auth/access";
import { authResponse } from "@/server/auth/http";

export const runtime = "nodejs";

export function GET(request: NextRequest): Promise<Response> {
  return authResponse(request, async () => {
    const user = await requireUser(request);
    return NextResponse.json({ user });
  });
}
