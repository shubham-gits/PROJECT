import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator, requireUser } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { deleteShift, getShiftDetails, updateShift } from "@/server/shifts";

export const runtime = "nodejs";

export function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shiftId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireUser(request);
    const { shiftId } = await params;
    return NextResponse.json(await getShiftDetails(actor, shiftId));
  });
}

export function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ shiftId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const coordinator = await requireCoordinator(request);
    const { shiftId } = await params;
    const shift = await updateShift(coordinator, shiftId, await readJson(request));
    return NextResponse.json({ shift });
  });
}

export function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ shiftId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const coordinator = await requireCoordinator(request);
    const { shiftId } = await params;
    await deleteShift(coordinator, shiftId, await readJson(request, { allowEmpty: true }));
    return new Response(null, { status: 204 });
  });
}
