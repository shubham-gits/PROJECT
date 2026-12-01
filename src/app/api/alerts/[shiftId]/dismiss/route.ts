import type { NextRequest } from "next/server";

import { dismissAlert } from "@/server/alerts";
import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";

export const runtime = "nodejs";

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ shiftId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireCoordinator(request);
    const { shiftId } = await params;
    await dismissAlert(actor, shiftId, await readJson(request, { allowEmpty: true }));
    return new Response(null, { status: 204 });
  });
}
