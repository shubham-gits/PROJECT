import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { generateSchedule } from "@/server/recurring-schedule";

export const runtime = "nodejs";

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ programId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const coordinator = await requireCoordinator(request);
    const { programId } = await params;
    const schedule = await generateSchedule(coordinator, programId, await readJson(request));
    return NextResponse.json(schedule, { status: schedule.created.length > 0 ? 201 : 200 });
  });
}
