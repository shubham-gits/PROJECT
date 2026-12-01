import { truncates } from "bcryptjs";
import { z } from "zod";

export const passwordCost = 12;
export const emailInput = z.string().trim().max(254).pipe(z.email("Enter a valid email address."));
const passwordInput = z.string().refine(
  (password) => !truncates(password),
  "Use a password that fits within 72 bytes.",
);

export const registrationInput = z.strictObject({
  email: emailInput,
  name: z.string().trim().min(1, "Enter your name.").max(100, "Use a name up to 100 characters."),
  password: passwordInput.min(8, "Use at least 8 characters."),
});

export const loginInput = z.strictObject({
  email: emailInput,
  password: passwordInput.min(1, "Enter your password."),
});
