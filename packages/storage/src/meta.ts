import { eq } from "drizzle-orm";
import type { Database } from "./database.js";
import { meta } from "./schema.js";

export type MetaRepository = ReturnType<typeof createMetaRepository>;

/** Internal key/value state, such as when the last backup was made. */
export function createMetaRepository(db: Database) {
  return {
    get(key: string): string | undefined {
      return db.select().from(meta).where(eq(meta.key, key)).get()?.value;
    },

    set(key: string, value: string): void {
      db.insert(meta)
        .values({ key, value })
        .onConflictDoUpdate({ target: meta.key, set: { value } })
        .run();
    },

    delete(key: string): boolean {
      return Number(db.delete(meta).where(eq(meta.key, key)).run().changes) > 0;
    },
  };
}
