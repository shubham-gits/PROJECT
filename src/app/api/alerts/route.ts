import { NextResponse, type NextRequest } from "next/server";

import { listAlerts } from "@/server/alerts";
import { requireUser } from "@/server/auth/access";
import { apiResponse } from "@/server/http";

export const runtime = "nodejs";

export function GET(request: NextRequest): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireUser(request);
    return NextResponse.json({ items: await listAlerts(user) });
  });
}
