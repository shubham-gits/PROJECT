import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { updateProgram } from "@/server/programs";

export const runtime = "nodejs";

export function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ programId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireCoordinator(request);
    const { programId } = await params;
    const program = await updateProgram(user, programId, await readJson(request));
    return NextResponse.json({ program });
  });
}
