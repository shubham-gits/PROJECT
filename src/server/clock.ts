export function now(): Date {
  return new Date();
}

export function organizationTimeZone(): string {
  return process.env.ORG_TIMEZONE || "Asia/Kolkata";
}
