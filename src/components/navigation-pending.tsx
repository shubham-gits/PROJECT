"use client";

import { useLinkStatus } from "next/link";

export function NavigationPending() {
  const { pending } = useLinkStatus();
  return pending && <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 bottom-1 h-0.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" />;
}
