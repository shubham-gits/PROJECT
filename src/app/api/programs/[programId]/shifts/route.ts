import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { createShift } from "@/server/shifts";

export const runtime = "nodejs";

export function POST(
  request: NextRequest,
  context: { params: Promise<{ programId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const coordinator = await requireCoordinator(request);
    const { programId } = await context.params;
    const shift = await createShift(coordinator, programId, await readJson(request));
    return NextResponse.json({ shift }, { status: 201 });
  });
}
