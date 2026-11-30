import { afterEach, expect, test, vi } from "vitest";

import { now } from "../src/server/clock";

afterEach(() => {
  vi.useRealTimers();
});

test("reads the current time on each call", () => {
  const initialTime = new Date("2026-01-05T00:00:00.000Z");
  const laterTime = new Date("2026-01-05T00:01:00.000Z");

  vi.useFakeTimers({ toFake: ["Date"], now: initialTime });
  expect(now()).toEqual(initialTime);

  vi.setSystemTime(laterTime);
  expect(now()).toEqual(laterTime);
});
