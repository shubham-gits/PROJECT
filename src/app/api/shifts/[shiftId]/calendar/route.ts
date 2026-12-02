import type { NextRequest } from "next/server";

import { requireUser } from "@/server/auth/access";
import { apiResponse } from "@/server/http";
import { exportShiftCalendar } from "@/server/shift-calendar";

export const runtime = "nodejs";

export function GET(request: NextRequest, { params }: { params: Promise<{ shiftId: string }> }): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireUser(request);
    const { shiftId } = await params;
    return new Response(await exportShiftCalendar(user, shiftId), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="volunteer-shift.ics"',
      },
    });
  });
}
