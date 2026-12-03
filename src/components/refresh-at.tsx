"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function RefreshAt({ reference, deadlines }: { reference: Date; deadlines: Date[] }) {
  const router = useRouter();
  const serverTime = reference.getTime();
  const remaining = deadlines.reduce((earliest, deadline) => {
    const delay = deadline.getTime() - serverTime;
    return delay > 0 ? Math.min(earliest, delay) : earliest;
  }, Infinity);

  useEffect(() => {
    if (!Number.isFinite(remaining)) return;
    const deadline = performance.now() + remaining;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const delay = deadline - performance.now();
      if (delay <= 0) router.refresh();
      else timer = setTimeout(schedule, Math.min(delay, 2_147_483_647));
    }
    schedule();
    return () => clearTimeout(timer);
  }, [remaining, router, serverTime]);

  return null;
}
