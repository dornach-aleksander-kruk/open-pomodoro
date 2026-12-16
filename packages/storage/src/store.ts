import { type Database, type OpenOptions, openDatabase } from "./database.js";
import { createMetaRepository } from "./meta.js";
import { prepareDatabasePath, resolveDataDir } from "./paths.js";
import { createSessionRepository } from "./sessions.js";
import { createSettingsRepository } from "./settings.js";
import { createTagRepository } from "./tags.js";

/** All repositories over one open database. */
export function createStore(db: Database, path = ":memory:") {
  return {
    path,
    db,
    sessions: createSessionRepository(db),
    tags: createTagRepository(db),
    settings: createSettingsRepository(db),
    meta: createMetaRepository(db),
    close: () => db.$client.close(),
  };
}

export type Store = ReturnType<typeof createStore>;

export interface StoreOptions extends OpenOptions {
  /** Defaults to `POMO_DATA_DIR` or the platform data folder. */
  dataDir?: string;
}

/** The migrated database in the data folder, with all repositories. */
export function openStore(options: StoreOptions = {}): Store {
  const dataDir = options.dataDir ?? resolveDataDir();
  const path = prepareDatabasePath(dataDir);
  return createStore(openDatabase(path, options), path);
}
