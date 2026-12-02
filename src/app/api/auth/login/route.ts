import { NextResponse } from "next/server";

import { loginHref, loginRole, safeLoginDestination } from "@/lib/login-destination";
import { apiResponse, readJson } from "@/server/http";
import { login } from "@/server/auth/login";
import { setSession } from "@/server/auth/session";
import { DomainError } from "@/server/errors";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const formRequest = request.headers.get("content-type")?.split(";")[0] === "application/x-www-form-urlencoded";
  const { searchParams } = new URL(request.url);
  const destination = safeLoginDestination(searchParams.get("returnTo"));
  const role = loginRole(searchParams.get("role"));
  const response = await apiResponse(request, async () => {
    let input: unknown;
    if (formRequest) {
      const form = await request.formData().catch(() => { throw new DomainError("VALIDATION"); });
      input = { email: form.get("email"), password: form.get("password") };
    } else {
      input = await readJson(request);
    }
    const user = await login(input);
    if (role && user.role !== role) throw new DomainError("LOGIN_ROLE_MISMATCH");
    const response = formRequest
      ? new NextResponse(null, { status: 303, headers: { Location: destination ?? "/dashboard" } })
      : NextResponse.json({ user });
    await setSession(response, user.id);
    return response;
  });
  if (!formRequest || response.status === 303 || response.status === 403) return response;

  const { error } = await response.json();
  return new NextResponse(null, {
    status: 303,
    headers: { Location: loginHref(destination, { ...(role && { role }), error: error.code }), "Cache-Control": "no-store" },
  });
}
