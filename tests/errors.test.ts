import { expect, test } from "vitest";

import { DomainError, errorResponse } from "../src/server/errors";

test("returns the status, code and message for a scheduling conflict", async () => {
  const message = "This shift is full. All 3 spots are taken.";
  const response = errorResponse(new DomainError("SHIFT_FULL", message));

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: { code: "SHIFT_FULL", message } });
});

test("includes field messages for invalid input", async () => {
  const fields = { requiredHeadcount: ["Enter a positive headcount."] };
  const response = errorResponse(new DomainError("VALIDATION", undefined, fields));

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: {
      code: "VALIDATION",
      message: "Check the information you entered and try again.",
      fields,
    },
  });
});

test("returns a generic response for an unexpected error", async () => {
  const response = errorResponse(new Error("Private database details"));

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
  });
});
