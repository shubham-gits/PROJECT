import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { setProgramArchived } from "@/server/programs";

export const runtime = "nodejs";

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ programId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireCoordinator(request);
    const { programId } = await params;
    const body = request.body ? await readJson(request) : undefined;
    const program = await setProgramArchived(user, programId, false, body);
    return NextResponse.json({ program });
  });
}
