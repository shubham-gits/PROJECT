import type { NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse } from "@/server/http";
import { exportRoster } from "@/server/roster";

export const runtime = "nodejs";

export function GET(request: NextRequest, { params }: { params: Promise<{ programId: string }> }): Promise<Response> {
  return apiResponse(request, async () => {
    const coordinator = await requireCoordinator(request);
    const { programId } = await params;
    return new Response(await exportRoster(coordinator, programId), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="program-roster.csv"',
      },
    });
  });
}
