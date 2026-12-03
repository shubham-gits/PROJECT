import type { Role } from "@/server/auth/access";

const signInPages = new Set([
  "/dashboard", "/dashboard/activity/signups", "/dashboard/activity/closed",
  "/programs", "/programs/requests", "/my-programs", "/shifts", "/shifts/new", "/alerts",
]);
const detailPath = /^\/(?:programs|shifts)\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function safeLoginDestination(value: unknown): string | undefined {
  if (typeof value !== "string" || value.includes("#")) return;
  const [path] = value.split("?", 1);
  if (!signInPages.has(path) && detailPath.exec(path)?.[0] !== path) return;
  const search = new URLSearchParams(value.slice(path.length + 1));
  return search.size ? `${path}?${search}` : path;
}

export function pagePath(path: string, search: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, values] of Object.entries(search)) {
    for (const value of typeof values === "string" ? [values] : values ?? []) params.append(name, value);
  }
  return params.size ? `${path}?${params}` : path;
}

export function loginHref(destination?: string, extra: Record<string, string> = {}): string {
  return pagePath("/login", { ...extra, returnTo: safeLoginDestination(destination) });
}

export function loginRole(value: unknown): Role | undefined {
  if (value === "coordinator" || value === "volunteer") return value;
}
