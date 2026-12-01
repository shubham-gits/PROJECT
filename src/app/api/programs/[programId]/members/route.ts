import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { addMember, listMembers, removeMember } from "@/server/memberships";

export const runtime = "nodejs";

type Context = { params: Promise<{ programId: string }> };

export function GET(request: NextRequest, { params }: Context): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireCoordinator(request);
    const { programId } = await params;
    return NextResponse.json({ items: await listMembers(actor, programId) });
  });
}

export function POST(request: NextRequest, { params }: Context): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireCoordinator(request);
    const { programId } = await params;
    const member = await addMember(actor, programId, await readJson(request));
    return NextResponse.json({ member }, { status: 201 });
  });
}

export function DELETE(request: NextRequest, { params }: Context): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireCoordinator(request);
    const { programId } = await params;
    await removeMember(actor, programId, await readJson(request));
    return new NextResponse(null, { status: 204 });
  });
}
