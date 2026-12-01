import type { Role } from "@/server/auth/access";

export function accountDestination(role: Role): string {
  return role === "volunteer" ? "/my-programs" : "/programs";
}
