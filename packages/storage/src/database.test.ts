import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { createDatabase, openDatabase } from "./database.js";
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
