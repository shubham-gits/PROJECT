import type { NextRequest } from "next/server";

import { markActivityAlertsRead } from "@/server/activity-alerts";
import { requireUser } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";

export const runtime = "nodejs";

export function POST(request: NextRequest): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireUser(request);
    await markActivityAlertsRead(actor, await readJson(request));
    return new Response(null, { status: 204 });
  });
}
