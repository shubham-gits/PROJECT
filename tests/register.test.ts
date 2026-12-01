import { expect, test, vi } from "vitest";

import { registerVolunteer } from "../src/server/auth/register";
import { getDb } from "../src/server/db";

vi.mock("../src/server/db", () => ({ getDb: vi.fn() }));

const validInput = {
  email: "volunteer@example.invalid",
  name: "Volunteer",
  password: "fixture-password",
};

test("rejects a role supplied in registration input before opening a database connection", async () => {
  await expect(registerVolunteer({ ...validInput, role: "coordinator" })).rejects.toMatchObject({
    code: "VALIDATION",
    status: 400,
  });
  expect(getDb).not.toHaveBeenCalled();
});

test("rejects a multibyte password that bcrypt would truncate", async () => {
  await expect(registerVolunteer({ ...validInput, password: "é".repeat(37) })).rejects.toMatchObject({
    code: "VALIDATION",
    fields: { password: ["Use a password that fits within 72 bytes."] },
  });
  expect(getDb).not.toHaveBeenCalled();
});
