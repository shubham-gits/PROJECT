import type { NextRequest } from "next/server";

import { requireUser } from "@/server/auth/access";
import { apiResponse, readJson } from "@/server/http";
import { cancelSignup } from "@/server/signups";

export const runtime = "nodejs";

export function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ signupId: string }> },
): Promise<Response> {
  return apiResponse(request, async () => {
    const actor = await requireUser(request);
    const { signupId } = await params;
    await cancelSignup(actor, signupId, await readJson(request, { allowEmpty: true }));
    return new Response(null, { status: 204 });
  });
}
