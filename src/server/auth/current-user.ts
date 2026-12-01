import { cookies } from "next/headers";
import { cache } from "react";

import { getSessionUser } from "./access";
import { sessionCookie } from "./session";

export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(sessionCookie)?.value;
  return getSessionUser(token);
});
