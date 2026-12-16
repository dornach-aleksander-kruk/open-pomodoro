export class StorageError extends Error {
  override name = "StorageError";
}

/** The SQLite error behind a failed Drizzle query, if there is one. */
export function sqliteMessage(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? error.cause.message : error.message;
}
