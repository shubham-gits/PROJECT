import { NextResponse, type NextRequest } from "next/server";

import { requireCoordinator, requireUser } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { createProgram, listPrograms } from "@/server/programs";

export const runtime = "nodejs";

export function GET(request: NextRequest): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireUser(request);
    const filters = Object.fromEntries(request.nextUrl.searchParams);
    return NextResponse.json({ items: await listPrograms(user, filters) });
  });
}

export function POST(request: NextRequest): Promise<Response> {
  return apiResponse(request, async () => {
    const user = await requireCoordinator(request);
    const program = await createProgram(user, await readJson(request));
    return NextResponse.json({ program }, { status: 201 });
  });
}
