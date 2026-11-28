// network/errors/AuthenticationExpiredError.ts
export class AuthenticationExpiredError extends Error {
  constructor(cause?: unknown) {
    super("Authentication expired", { cause });

    this.name = "AuthenticationExpiredError";
  }
}
