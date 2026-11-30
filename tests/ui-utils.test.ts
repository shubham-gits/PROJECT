import { expect, test } from "vitest";

import { cn } from "../src/lib/utils";

test("caller-provided padding overrides the component default", () => {
  expect(cn("rounded-md px-2", "px-4")).toBe("rounded-md px-4");
});
