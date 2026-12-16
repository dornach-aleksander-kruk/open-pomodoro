import { findTagByName, type Tag, TagSchema } from "@open-pomodoro/core";
import { asc, eq } from "drizzle-orm";
import type { Database } from "./database.js";
import { StorageError, sqliteMessage } from "./errors.js";
import { tags } from "./schema.js";

export type TagRepository = ReturnType<typeof createTagRepository>;

export function createTagRepository(db: Database) {
  const all = (): Tag[] => db.select().from(tags).orderBy(asc(tags.name), asc(tags.id)).all();

  /** Validates the tag and checks its name is free, ignoring case (also for non-ASCII letters). */
  function prepare(input: Tag): Tag {
    const result = TagSchema.safeParse(input);
    if (!result.success) {
      throw new StorageError(`Invalid tag: ${result.error.issues[0]?.message}`);
    }
    const tag = result.data;
    const clash = findTagByName(all(), tag.name);
    if (clash && clash.id !== tag.id) {
      throw new StorageError(`A tag named "${clash.name}" already exists`);
    }
    return tag;
  }

  return {
    /** Tags sorted by name. Archived ones are left out unless asked for. */
    list(options: { includeArchived?: boolean } = {}): Tag[] {
      const list = all();
      return options.includeArchived ? list : list.filter((t) => !t.archived);
    },

    findById(id: string): Tag | undefined {
      return db.select().from(tags).where(eq(tags.id, id)).get();
    },

    /** Finds a tag as the user typed its name, ignoring case and extra spaces. */
    findByName(name: string): Tag | undefined {
      return findTagByName(all(), name);
    },

    insert(input: Tag): Tag {
      const tag = prepare(input);
      try {
        db.insert(tags).values(tag).run();
      } catch (error) {
        throw new StorageError(`Could not save tag ${tag.id}: ${sqliteMessage(error)}`, {
          cause: error,
        });
      }
      return tag;
    },

    /** Renames, recolors, archives or restores a tag. */
    update(input: Tag): Tag {
      const tag = prepare(input);
      const { id, ...values } = tag;
      const changes = Number(db.update(tags).set(values).where(eq(tags.id, id)).run().changes);
      if (changes === 0) throw new StorageError(`Tag ${id} not found`);
      return tag;
    },

    /** Deletes a tag; its sessions stay, untagged. Prefer archiving to keep stats by tag. */
    delete(id: string): boolean {
      return Number(db.delete(tags).where(eq(tags.id, id)).run().changes) > 0;
    },
  };
}
