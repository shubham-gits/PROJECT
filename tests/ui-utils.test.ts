import { expect, test } from "vitest";

import { loginHref, safeLoginDestination } from "../src/lib/login-destination";
import { cn } from "../src/lib/utils";

test("caller-provided padding overrides the component default", () => {
  expect(cn("rounded-md px-2", "px-4")).toBe("rounded-md px-4");
});

test("sign-in destinations are allowlisted and preserve the view query", () => {
  const search = "/shifts?q=Food+Pantry&page=2";
  expect(safeLoginDestination(search)).toBe(search);
  expect(new URL(loginHref(search), "https://schedule.example.invalid").searchParams.get("returnTo")).toBe(search);
  for (const page of ["/login", "/register", "/api/auth/login", "/unknown", "https://other.example.invalid/"]) {
    expect(safeLoginDestination(page)).toBeUndefined();
  }
  const shift = "/shifts/00000000-0000-4000-8000-000000000000";
  expect(safeLoginDestination(shift)).toBe(shift);
  expect(safeLoginDestination(`${shift}\n`)).toBeUndefined();
});
