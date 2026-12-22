import { cpSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { createDatabase, MIGRATIONS_FOLDER, openDatabase } from "./database.js";
import { StorageError } from "./errors.js";
import { backupPath, backUpBefore } from "./migrations.js";
import { useTempDirs } from "./test-helpers.js";

const notes = sqliteTable("notes", {
  id: integer("id").primaryKey(),
  body: text("body").notNull(),
});

const createNotesTable = sql`CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL)`;

function tableNames(db: ReturnType<typeof createDatabase>): string[] {
  return db.$client
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => String(row.name));
}

describe("createDatabase", () => {
  const tempDir = useTempDirs();

  it("runs Drizzle queries on node:sqlite", async () => {
    const db = createDatabase(":memory:");
    await db.run(createNotesTable);

    await db.insert(notes).values([{ body: "first" }, { body: "second" }]);
    const rows = await db.select().from(notes).where(eq(notes.body, "second"));

    expect(rows).toEqual([{ id: 2, body: "second" }]);
    db.$client.close();
  });

  it("opens a file database in WAL mode, visible to a second connection", async () => {
    const path = join(tempDir(), "db.sqlite");

    const writer = createDatabase(path);
    await writer.run(createNotesTable);
    await writer.insert(notes).values({ body: "shared" });

    const reader = createDatabase(path);
    const mode = reader.$client.prepare("PRAGMA journal_mode").get();
    expect(mode).toEqual({ journal_mode: "wal" });
    expect(await reader.select().from(notes)).toEqual([{ id: 1, body: "shared" }]);

    writer.$client.close();
    reader.$client.close();
  });

  it("enforces foreign keys", () => {
    const db = createDatabase(":memory:");
    expect(db.$client.prepare("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    db.$client.close();
  });
});

describe("openDatabase", () => {
  const tempDir = useTempDirs();

  it("creates the schema", () => {
    const db = openDatabase(":memory:");
    expect(tableNames(db)).toEqual(
      expect.arrayContaining(["meta", "sessions", "settings", "tags"]),
    );
    db.$client.close();
  });

  it("can be opened again on a migrated file without changing it", () => {
    const path = join(tempDir(), "db.sqlite");
    openDatabase(path).$client.close();

    const db = openDatabase(path);
    const applied = db.$client.prepare("SELECT count(*) AS n FROM __drizzle_migrations").get();
    expect(applied).toEqual({ n: 1 });
    db.$client.close();
  });

  it("closes the connection and rethrows when a migration fails", () => {
    const dir = tempDir();
    const migration = join(dir, "20260101000000_broken");
    mkdirSync(migration);
    writeFileSync(join(migration, "migration.sql"), "THIS IS NOT SQL;");
    const path = join(dir, "db.sqlite");

    expect(() => openDatabase(path, { migrationsFolder: dir })).toThrow();
    // The file isn't left locked by a dangling connection.
    const again = createDatabase(path);
    expect(tableNames(again)).not.toContain("sessions");
    again.$client.close();
  });
});

describe("openDatabase after an update of pomo", () => {
  const tempDir = useTempDirs();
  const NEXT = "20990101000000_next";

  /** The real migrations plus one from a future version. */
  function nextMigrations(sqlText = "ALTER TABLE tags ADD COLUMN emoji text;"): string {
    const folder = join(tempDir(), "migrations");
    cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
    mkdirSync(join(folder, NEXT));
    writeFileSync(join(folder, NEXT, "migration.sql"), sqlText);
    return folder;
  }

  /** A database file made by the current version, with one tag. */
  function currentDatabase(): { dir: string; path: string } {
    const dir = tempDir();
    const path = join(dir, "pomo.sqlite");
    const db = openDatabase(path);
    addTag(db, "writing");
    db.$client.close();
    return { dir, path };
  }

  const addTag = (db: ReturnType<typeof createDatabase>, name: string) =>
    db.$client.prepare("INSERT INTO tags (id, name, archived) VALUES (?, ?, 0)").run(name, name);

  function read(path: string) {
    const { $client } = createDatabase(path);
    try {
      return {
        tags: $client
          .prepare("SELECT name FROM tags ORDER BY name")
          .all()
          .map((row) => row.name),
        columns: $client
          .prepare("SELECT name FROM pragma_table_info('tags')")
          .all()
          .map((row) => row.name),
      };
    } finally {
      $client.close();
    }
  }

  it("copies the data before migrating it, including what is only in the WAL", () => {
    const { path } = currentDatabase();
    const other = createDatabase(path);
    addTag(other, "reading");

    openDatabase(path, { migrationsFolder: nextMigrations() }).$client.close();
    other.$client.close();

    expect(read(path).columns).toContain("emoji");
    const backup = read(backupPath(path, NEXT));
    expect(backup.tags).toEqual(["reading", "writing"]);
    expect(backup.columns).not.toContain("emoji");
  });

  it("makes a copy that this version can open", () => {
    const { path } = currentDatabase();
    openDatabase(path, { migrationsFolder: nextMigrations() }).$client.close();
    const db = openDatabase(backupPath(path, NEXT));
    expect(db.$client.prepare("SELECT name FROM tags").all()).toHaveLength(1);
    db.$client.close();
  });

  it("makes no copy for a new database or when nothing is pending", () => {
    const { dir, path } = currentDatabase();
    openDatabase(path).$client.close();
    expect(readdirSync(dir)).toEqual(["pomo.sqlite"]);
  });

  it("keeps the data when a migration fails, and one copy with the latest data", () => {
    const { dir, path } = currentDatabase();
    const broken = nextMigrations(
      "ALTER TABLE tags ADD COLUMN emoji text;--> statement-breakpoint\nTHIS IS NOT SQL;",
    );
    expect(() => openDatabase(path, { migrationsFolder: broken })).toThrow();
    expect(read(path)).toMatchObject({ tags: ["writing"] });
    expect(read(path).columns).not.toContain("emoji");

    const db = openDatabase(path);
    addTag(db, "reading");
    db.$client.close();
    expect(() => openDatabase(path, { migrationsFolder: broken })).toThrow();
    expect(read(backupPath(path, NEXT)).tags).toEqual(["reading", "writing"]);
    expect(readdirSync(dir).sort()).toEqual([`pomo-before-${NEXT}.sqlite`, "pomo.sqlite"]);
  });

  it("doesn't migrate when the copy can't be made", () => {
    const { path } = currentDatabase();
    // A folder in the way makes the final rename fail.
    mkdirSync(join(backupPath(path, NEXT), "in-the-way"), { recursive: true });

    const open = () => openDatabase(path, { migrationsFolder: nextMigrations() });
    expect(open).toThrow(StorageError);
    expect(open).toThrow("couldn't back up your data before updating it, so nothing was changed");
    expect(read(path).columns).not.toContain("emoji");
  });

  it("keeps the first copy when another pomo migrated in the meantime", () => {
    const { dir, path } = currentDatabase();
    const migrated = openDatabase(path, { migrationsFolder: nextMigrations() });
    // This process saw the migration as pending just before the other one applied it.
    backUpBefore(migrated.$client, path, NEXT);
    migrated.$client.close();

    expect(read(backupPath(path, NEXT)).columns).not.toContain("emoji");
    expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("refuses a database from a newer version and leaves it unchanged", () => {
    const { dir, path } = currentDatabase();
    openDatabase(path, { migrationsFolder: nextMigrations() }).$client.close();
    const files = readdirSync(dir);

    expect(() => openDatabase(path)).toThrow(StorageError);
    expect(() => openDatabase(path)).toThrow("newer version of pomo");
    expect(read(path)).toMatchObject({ tags: ["writing"] });
    expect(readdirSync(dir)).toEqual(files);
  });
});
