import { NextResponse } from "next/server";

import { authResponse, readAuthInput } from "@/server/auth/http";
import { registerVolunteer } from "@/server/auth/register";

export const runtime = "nodejs";

export function POST(request: Request): Promise<Response> {
  return authResponse(request, async () => {
    const user = await registerVolunteer(await readAuthInput(request));
    return NextResponse.json({ user }, { status: 201 });
  });
}
