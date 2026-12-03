import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator, requireUser } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { requestProgramMembership, reviewProgramJoinRequest } from "@/server/memberships";

export const runtime = "nodejs";

type Context = { params: Promise<{ programId: string }> };

export function POST(request: NextRequest, { params }: Context): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireUser(request);
    const { programId } = await params;
    await requestProgramMembership(actor, programId);
    return new NextResponse(null, { status: 201 });
  });
}

export function PATCH(request: NextRequest, { params }: Context): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireCoordinator(request);
    const { programId } = await params;
    await reviewProgramJoinRequest(actor, programId, await readJson(request));
    return new NextResponse(null, { status: 204 });
  });
}
