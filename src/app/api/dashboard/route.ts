import { NextResponse, type NextRequest } from "next/server";

import { requireUser } from "@/server/auth/access";
import { getDashboard } from "@/server/dashboard";
import { apiResponse } from "@/server/http";

export const runtime = "nodejs";

export function GET(request: NextRequest): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireUser(request);
    const { weekStart, timeZone, totals, byState, byProgram, weeklySignups } = await getDashboard(user);
    return NextResponse.json({ weekStart, timeZone, totals, byState, byProgram, weeklySignups });
  });
}
