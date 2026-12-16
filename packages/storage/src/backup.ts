import { type BackupData, findTagByName, isFinished, type Tag } from "@open-pomodoro/core";
import { asc } from "drizzle-orm";
import type { Database } from "./database.js";
import { StorageError, sqliteMessage } from "./errors.js";
import { sessions, settings, tags } from "./schema.js";
import { createSessionRepository } from "./sessions.js";
import { createSettingsRepository } from "./settings.js";
import { createTagRepository } from "./tags.js";

/** Everything a backup holds: settings, all tags (archived too) and finished sessions. */
export function readBackupData(db: Database): BackupData {
  return {
    settings: createSettingsRepository(db).load(),
    tags: createTagRepository(db).list({ includeArchived: true }),
    sessions: createSessionRepository(db).listAll().filter(isFinished),
  };
}

/**
 * - merge: adds what's new and updates what's already there (matched by id),
 *   keeping everything else, including your settings and the running timer.
 *   A backup tag with the same name as one of yours is merged into yours.
 * - replace: the database becomes exactly the backup. Anything not in it,
 *   including the running timer, is removed.
 */
export type ImportMode = "merge" | "replace";

export interface ImportSummary {
  tagsAdded: number;
  tagsUpdated: number;
  /** Backup tags merged into an existing tag with the same name. */
  tagsMatchedByName: number;
  sessionsAdded: number;
  sessionsUpdated: number;
  settingsReplaced: boolean;
}

/** Imports a parsed backup (see `parseBackup` in core) in one transaction: all or nothing. */
export function importBackup(db: Database, data: BackupData, mode: ImportMode): ImportSummary {
  const summary: ImportSummary = {
    tagsAdded: 0,
    tagsUpdated: 0,
    tagsMatchedByName: 0,
    sessionsAdded: 0,
    sessionsUpdated: 0,
    settingsReplaced: mode === "replace",
  };

  try {
    db.transaction((tx) => {
      if (mode === "replace") {
        tx.delete(sessions).run();
        tx.delete(tags).run();
        tx.delete(settings).run();
        for (const [key, value] of Object.entries(data.settings)) {
          tx.insert(settings)
            .values({ key, value: JSON.stringify(value) })
            .run();
        }
      }

      const existingTags: Tag[] = tx.select().from(tags).orderBy(asc(tags.id)).all();
      const existingTagIds = new Set(existingTags.map((t) => t.id));
      const tagIdMap = new Map<string, string>();

      for (const tag of data.tags) {
        const sameName = existingTagIds.has(tag.id)
          ? undefined
          : findTagByName(existingTags, tag.name);
        if (sameName) {
          tagIdMap.set(tag.id, sameName.id);
          summary.tagsMatchedByName += 1;
          continue;
        }
        const { id, ...values } = tag;
        tx.insert(tags).values(tag).onConflictDoUpdate({ target: tags.id, set: values }).run();
        if (existingTagIds.has(id)) summary.tagsUpdated += 1;
        else summary.tagsAdded += 1;
      }

      const existingSessionIds = new Set(
        tx
          .select({ id: sessions.id })
          .from(sessions)
          .all()
          .map((s) => s.id),
      );
      for (const session of data.sessions) {
        const row = {
          ...session,
          tagId: session.tagId === null ? null : (tagIdMap.get(session.tagId) ?? session.tagId),
        };
        const { id, ...values } = row;
        tx.insert(sessions)
          .values(row)
          .onConflictDoUpdate({ target: sessions.id, set: values })
          .run();
        if (existingSessionIds.has(id)) summary.sessionsUpdated += 1;
        else summary.sessionsAdded += 1;
      }
    });
  } catch (error) {
    throw new StorageError(`Import failed, nothing was changed: ${sqliteMessage(error)}`, {
      cause: error,
    });
  }

  return summary;
}
