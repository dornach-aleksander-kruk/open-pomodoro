import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabase } from "./database.js";

const notes = sqliteTable("notes", {
  id: integer("id").primaryKey(),
  body: text("body").notNull(),
});

const createNotesTable = sql`CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL)`;

describe("createDatabase", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it("runs Drizzle queries on node:sqlite", async () => {
    const db = createDatabase(":memory:");
    await db.run(createNotesTable);

    await db.insert(notes).values([{ body: "first" }, { body: "second" }]);
    const rows = await db.select().from(notes).where(eq(notes.body, "second"));

    expect(rows).toEqual([{ id: 2, body: "second" }]);
  });

  it("opens a file database in WAL mode, visible to a second connection", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pomo-"));
    dirs.push(dir);
    const path = join(dir, "db.sqlite");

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
});
