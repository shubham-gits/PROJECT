import { NextResponse } from "next/server";

import { apiResponse } from "@/server/http";
import { clearSession } from "@/server/auth/session";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return apiResponse(request, () => {
    const response = new NextResponse(null, { status: 204 });
    clearSession(response);
    return response;
  });
}
