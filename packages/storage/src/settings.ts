import { isSettingKey, type SettingKey, type Settings, SettingsSchema } from "@open-pomodoro/core";
import { eq } from "drizzle-orm";
import type { Database } from "./database.js";
import { StorageError } from "./errors.js";
import { settings } from "./schema.js";

export type SettingsRepository = ReturnType<typeof createSettingsRepository>;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createSettingsRepository(db: Database) {
  function write<K extends SettingKey>(key: K, value: Settings[K]): void {
    const json = JSON.stringify(value);
    db.insert(settings)
      .values({ key, value: json })
      .onConflictDoUpdate({ target: settings.key, set: { value: json } })
      .run();
  }

  return {
    /**
     * Full settings: stored values over defaults. A stored value that is
     * unknown, not JSON or no longer valid is ignored, so one bad row never
     * breaks the app.
     */
    load(): Settings {
      const stored: Record<string, unknown> = {};
      for (const row of db.select().from(settings).all()) {
        if (!isSettingKey(row.key)) continue;
        const value = SettingsSchema.shape[row.key].safeParse(parseJson(row.value));
        if (value.success) stored[row.key] = value.data;
      }
      // Every value was validated above; parse only fills in the defaults.
      return SettingsSchema.parse(stored);
    },

    /** Stores one setting after validating it. */
    set<K extends SettingKey>(key: K, value: Settings[K]): void {
      if (!isSettingKey(key)) throw new StorageError(`Unknown setting ${String(key)}`);
      const result = SettingsSchema.shape[key].safeParse(value);
      if (!result.success) {
        throw new StorageError(`${key}: ${result.error.issues[0]?.message}`);
      }
      write(key, result.data as Settings[K]);
    },

    /** Stores every setting, e.g. from a backup. */
    replaceAll(next: Settings): void {
      const result = SettingsSchema.safeParse(next);
      if (!result.success) throw new StorageError(`Invalid settings: ${result.error.message}`);
      db.transaction((tx) => {
        tx.delete(settings).run();
        for (const [key, value] of Object.entries(result.data)) {
          tx.insert(settings)
            .values({ key, value: JSON.stringify(value) })
            .run();
        }
      });
    },

    /** Goes back to the default for one setting, or for all of them. */
    reset(key?: SettingKey): void {
      if (key === undefined) db.delete(settings).run();
      else db.delete(settings).where(eq(settings.key, key)).run();
    },
  };
}
