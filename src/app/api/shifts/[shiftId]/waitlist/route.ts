import type { NextRequest } from "next/server";

import { requireUser } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { joinWaitlist, leaveWaitlist } from "@/server/waitlist";

export const runtime = "nodejs";

type Context = { params: Promise<{ shiftId: string }> };

export function POST(request: NextRequest, { params }: Context): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireUser(request);
    const { shiftId } = await params;
    await joinWaitlist(actor, shiftId, await readJson(request, { allowEmpty: true }));
    return new Response(null, { status: 204 });
  });
}

export function DELETE(request: NextRequest, { params }: Context): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireUser(request);
    const { shiftId } = await params;
    await leaveWaitlist(actor, shiftId, await readJson(request, { allowEmpty: true }));
    return new Response(null, { status: 204 });
  });
}
