import { SignJWT, jwtVerify } from "jose";
import type { NextResponse } from "next/server";
import { z } from "zod";

import { now } from "../clock.ts";

export const sessionCookie = "__Host-volunteer_session";
const sessionSeconds = 7 * 24 * 60 * 60;
const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;
const userIdInput = z.uuid();

function sessionKey(): Uint8Array {
  const key = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
  if (key.byteLength < 32) throw new Error("SESSION_SECRET must contain at least 32 bytes.");
  return key;
}

export async function setSession(response: NextResponse, userId: string): Promise<void> {
  const expires = Math.floor(now().getTime() / 1000) + sessionSeconds;
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setExpirationTime(expires)
    .sign(sessionKey());
  response.cookies.set(sessionCookie, token, { ...cookieOptions, maxAge: sessionSeconds });
}

export function clearSession(response: NextResponse): void {
  response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
}

export async function readSessionUserId(token?: string): Promise<string | undefined> {
  if (!token) return;
  const key = sessionKey();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      currentDate: now(),
      requiredClaims: ["sub", "exp"],
    });
    return userIdInput.safeParse(payload.sub).data;
  } catch {
    return;
  }
}
