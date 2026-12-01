import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { addShiftNote } from "@/server/shifts";

export const runtime = "nodejs";

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ shiftId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireCoordinator(request);
    const { shiftId } = await params;
    const event = await addShiftNote(actor, shiftId, await readJson(request));
    return NextResponse.json({ event }, { status: 201 });
  });
}
