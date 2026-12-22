import { renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { StorageError, sqliteMessage } from "./errors.js";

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

/** Where the copy made before `migration` goes: next to the database. */
export function backupPath(databasePath: string, migration: string): string {
  return join(dirname(databasePath), `pomo-before-${migration}.sqlite`);
}

/**
 * Copies the database before `migration` changes it. A copy left by an earlier,
 * failed attempt is replaced, since the database may have new data since then.
 */
export function backUpBefore(client: DatabaseSync, databasePath: string, migration: string): void {
  const target = backupPath(databasePath, migration);
  const partial = `${target}.${process.pid}.tmp`;
  try {
    // Unlike copying the file, this includes what is still in the WAL.
    client.prepare("VACUUM INTO ?").run(partial);
    // Another pomo may have migrated in the meantime, and then this copy may
    // have the new schema. That pomo made its own copy; don't replace it.
    if (!appliedMigrations(client).includes(migration)) renameSync(partial, target);
  } catch (error) {
    throw new StorageError(
      `couldn't back up your data before updating it, so nothing was changed: ${sqliteMessage(error)}`,
      { cause: error },
    );
  } finally {
    rmSync(partial, { force: true });
  }
}
