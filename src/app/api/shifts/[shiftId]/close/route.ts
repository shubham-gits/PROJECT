import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { closeShift } from "@/server/shifts";

export const runtime = "nodejs";

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ shiftId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireCoordinator(request);
    const { shiftId } = await params;
    const shift = await closeShift(actor, shiftId, await readJson(request, { allowEmpty: true }));
    return NextResponse.json({ shift });
  });
}
