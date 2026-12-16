import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import envPaths from "env-paths";

export const DATABASE_FILE = "pomo.sqlite";

/**
 * Where open-pomodoro keeps its data: `POMO_DATA_DIR` if set (tests, Docker,
 * a synced folder), otherwise the platform's data folder, e.g.
 * `~/.local/share/open-pomodoro` on Linux.
 */
export function resolveDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.POMO_DATA_DIR?.trim();
  if (override) return resolve(override);
  return envPaths("open-pomodoro", { suffix: "" }).data;
}

/** The database file in `dataDir`, creating the folder if needed. */
export function prepareDatabasePath(dataDir: string): string {
  mkdirSync(dataDir, { recursive: true });
  return join(dataDir, DATABASE_FILE);
}
