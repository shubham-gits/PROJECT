import { NextResponse, type NextRequest } from "next/server";

import { requireUser } from "@/server/auth/access";
import { apiResponse } from "@/server/http";
import { discoverShifts } from "@/server/shift-discovery";

export const runtime = "nodejs";

export function GET(request: NextRequest): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireUser(request);
    return NextResponse.json(await discoverShifts(user, Object.fromEntries(request.nextUrl.searchParams)));
  });
}
