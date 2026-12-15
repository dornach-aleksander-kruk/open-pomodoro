import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/node-sqlite";

export type Database = ReturnType<typeof createDatabase>;

/**
 * Opens the SQLite database at `path` (":memory:" for tests).
 * WAL lets the TUI and one-off CLI commands use the same file at once.
 */
export function createDatabase(path: string) {
  const client = new DatabaseSync(path);
  client.exec("PRAGMA journal_mode = WAL;");
  client.exec("PRAGMA foreign_keys = ON;");
  client.exec("PRAGMA busy_timeout = 5000;");
  return drizzle({ client });
}
