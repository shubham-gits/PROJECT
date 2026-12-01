import { z } from "zod";

import { DomainError } from "./errors.ts";

export const calendarDateInput = z.iso.date("Enter a valid date.")
  .refine((date) => !date.startsWith("0000-"), "Enter a valid year.");

export function validateInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const { fieldErrors, formErrors } = z.flattenError(result.error);
    const fields = Object.entries(fieldErrors).filter(
      (entry): entry is [string, string[]] => Array.isArray(entry[1]),
    );
    throw new DomainError("VALIDATION", formErrors[0], Object.fromEntries(fields));
  }
  return result.data;
}
