import { NextResponse } from "next/server";

import { apiResponse, readJson } from "@/server/http";
import { registerVolunteer } from "@/server/auth/register";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await registerVolunteer(await readJson(request));
    return NextResponse.json({ user }, { status: 201 });
  });
}
