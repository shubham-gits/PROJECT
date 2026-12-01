import { NextResponse, type NextRequest } from "next/server";

import { requireUser } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { createSignup } from "@/server/signups";

export const runtime = "nodejs";

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ shiftId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireUser(request);
    const { shiftId } = await params;
    const signup = await createSignup(user, shiftId, await readJson(request, { allowEmpty: true }));
    return NextResponse.json({ signup }, { status: 201 });
  });
}
