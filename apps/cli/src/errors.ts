import { SessionError } from "@open-pomodoro/core";
import { StorageError } from "@open-pomodoro/storage";

/** A problem the user can fix: printed as a plain message, without a stack trace. */
export class CliError extends Error {
  override name = "CliError";
}

export function isUserError(error: unknown): error is Error {
  return (
    error instanceof CliError || error instanceof StorageError || error instanceof SessionError
  );
}
