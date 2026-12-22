import type { DatabaseSync } from "node:sqlite";
import { StorageError } from "./errors.js";

/** Names of the migrations the database already has, oldest first; none for a new file. */
export function appliedMigrations(client: DatabaseSync): string[] {
  const table = client
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
    .get();
  if (!table) return [];
  return client
    .prepare("SELECT name FROM __drizzle_migrations ORDER BY id")
    .all()
    .map((row) => String(row.name));
}

/**
 * Refuses a database that a newer pomo has migrated. Drizzle skips migrations
 * it doesn't know, so an old pomo would go on to write data in the old format.
 */
export function assertNotNewer(applied: readonly string[], known: readonly string[]): void {
  if (applied.every((name) => known.includes(name))) return;
  throw new StorageError(
    "your data was last used by a newer version of pomo, which this one can't read safely. " +
      "Update pomo: npm install -g open-pomodoro@latest",
  );
}
