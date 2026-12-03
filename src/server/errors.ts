const errorCatalog = {
  VALIDATION: { status: 400, message: "Check the information you entered and try again." },
  UNAUTHENTICATED: { status: 401, message: "Sign in to continue." },
  INVALID_CREDENTIALS: { status: 401, message: "The email or password is incorrect." },
  LOGIN_ROLE_MISMATCH: { status: 401, message: "Use the sign-in page for your account role." },
  FORBIDDEN: { status: 403, message: "You do not have permission to do that." },
  NOT_A_MEMBER: {
    status: 403,
    message: "The volunteer must belong to this program before signing up.",
  },
  NOT_FOUND: { status: 404, message: "The requested item could not be found." },
  ALREADY_A_MEMBER: { status: 409, message: "This volunteer already belongs to the program." },
  JOIN_REQUEST_EXISTS: { status: 409, message: "You’ve already requested to join this program." },
  MEMBER_HAS_UPCOMING_SIGNUPS: {
    status: 409,
    message: "Cancel this volunteer’s upcoming or in-progress signups in this program before removing them.",
  },
  EMAIL_IN_USE: { status: 409, message: "That email address is already registered." },
  SHIFT_ALREADY_EXISTS: {
    status: 409,
    message: "This program already has a shift at that start time. Choose a different date or start time.",
  },
  SHIFT_FULL: { status: 409, message: "This shift is full." },
  WAITLIST_UNAVAILABLE: { status: 409, message: "The waitlist is only available before the shift starts." },
  WAITLIST_PRIORITY: { status: 409, message: "The remaining spots are reserved for volunteers on the waitlist." },
  SHIFT_CLOSED: { status: 409, message: "This shift is closed." },
  SHIFT_ENDED: { status: 409, message: "This shift has already ended." },
  OVERLAP: {
    status: 409,
    message: "This shift overlaps another signup for the same volunteer. Choose a shift at a different time.",
  },
  ALREADY_SIGNED_UP: {
    status: 409,
    message: "The volunteer already has an active signup for this shift.",
  },
  PROGRAM_ARCHIVED: { status: 409, message: "This program is archived. New signups are unavailable." },
  ALREADY_CANCELLED: { status: 409, message: "This signup has already been cancelled." },
  TOO_EARLY_TO_CLOSE: { status: 409, message: "Wait until the shift ends before closing it." },
  HEADCOUNT_BELOW_SIGNUPS: {
    status: 409,
    message: "The required headcount cannot be below the number of active signups.",
  },
  RATE_LIMITED: { status: 429, message: "Too many sign-in attempts. Wait up to 15 minutes and try again." },
} as const;

export type DomainErrorCode = keyof typeof errorCatalog;

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly status: number;
  readonly fields?: Record<string, string[]>;

  constructor(
    code: DomainErrorCode,
    message: string = errorCatalog[code].message,
    fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.status = errorCatalog[code].status;
    this.fields = fields;
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof DomainError) {
    return Response.json(
      { error: { code: error.code, message: error.message, fields: error.fields } },
      { status: error.status },
    );
  }

  return Response.json(
    { error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}
