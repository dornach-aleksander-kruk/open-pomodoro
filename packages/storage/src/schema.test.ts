import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { meta, type SessionRow, sessions, settings, tags } from "./schema.js";
import { MINUTE, T0, useMemoryDatabase } from "./test-helpers.js";

type NewSession = typeof sessions.$inferInsert;

const finishedRow = (overrides: Partial<NewSession> = {}): NewSession => ({
  id: "s1",
  kind: "focus",
  status: "completed",
  plannedMs: 25 * MINUTE,
  startedAt: T0,
  endedAt: T0 + 25 * MINUTE,
  ...overrides,
});

const runningRow = (overrides: Partial<NewSession> = {}): NewSession =>
  finishedRow({ status: "running", endedAt: null, ...overrides });

/** The CHECK constraint or index named in the SQLite error. */
function violation(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    const cause = (error as { cause?: Error }).cause ?? (error as Error);
    return cause.message;
  }
  throw new Error("Expected the statement to fail");
}

describe("sessions table", () => {
  const memoryDb = useMemoryDatabase();

  it("stores a session with defaults for counters", () => {
    const db = memoryDb();
    db.insert(sessions).values(finishedRow()).run();

    const row = db.select().from(sessions).get() as SessionRow;
    expect(row).toMatchObject({
      pausedAt: null,
      pausedTotalMs: 0,
      tagId: null,
      note: null,
      interruptionsInternal: 0,
      interruptionsExternal: 0,
    });
  });

  it("allows only one running or paused session", () => {
    const db = memoryDb();
    db.insert(sessions)
      .values(runningRow({ id: "a" }))
      .run();

    expect(
      violation(() =>
        db
          .insert(sessions)
          .values(runningRow({ id: "b" }))
          .run(),
      ),
    ).toMatch(/UNIQUE constraint failed/);
    expect(
      violation(() =>
        db
          .insert(sessions)
          .values(runningRow({ id: "c", status: "paused", pausedAt: T0 }))
          .run(),
      ),
    ).toMatch(/UNIQUE constraint failed/);
  });

  it("allows any number of finished sessions next to the active one", () => {
    const db = memoryDb();
    db.insert(sessions)
      .values([runningRow({ id: "a" }), finishedRow({ id: "b" }), finishedRow({ id: "c" })])
      .run();
    expect(db.select().from(sessions).all()).toHaveLength(3);
  });

  it.each([
    ["an unknown kind", { kind: "nap" as never }, "sessions_kind_valid"],
    ["an unknown status", { status: "done" as never }, "sessions_status_valid"],
    ["a zero length", { plannedMs: 0 }, "sessions_planned_ms_positive"],
    ["a negative pause total", { pausedTotalMs: -1 }, "sessions_paused_total_ms_non_negative"],
    [
      "negative interruptions",
      { interruptionsExternal: -1 },
      "sessions_interruptions_non_negative",
    ],
    ["a finished session without an end", { endedAt: null }, "sessions_ended_at_matches_status"],
    ["an end before the start", { endedAt: T0 - 1 }, "sessions_ends_after_start"],
  ])("rejects %s", (_, overrides, constraint) => {
    const db = memoryDb();
    expect(violation(() => db.insert(sessions).values(finishedRow(overrides)).run())).toContain(
      constraint,
    );
  });

  it("rejects an active session that has an end", () => {
    const db = memoryDb();
    expect(
      violation(() =>
        db
          .insert(sessions)
          .values(runningRow({ endedAt: T0 + MINUTE }))
          .run(),
      ),
    ).toContain("sessions_ended_at_matches_status");
  });

  it("rejects a tag that doesn't exist", () => {
    const db = memoryDb();
    expect(
      violation(() =>
        db
          .insert(sessions)
          .values(finishedRow({ tagId: "nope" }))
          .run(),
      ),
    ).toMatch(/FOREIGN KEY constraint failed/);
  });

  it("keeps sessions, untagged, when their tag is deleted", () => {
    const db = memoryDb();
    db.insert(tags).values({ id: "t1", name: "writing" }).run();
    db.insert(sessions)
      .values(finishedRow({ tagId: "t1" }))
      .run();

    db.delete(tags).where(eq(tags.id, "t1")).run();

    expect(db.select().from(sessions).get()).toMatchObject({ id: "s1", tagId: null });
  });
});

describe("tags table", () => {
  const memoryDb = useMemoryDatabase();

  it("stores a tag, not archived by default", () => {
    const db = memoryDb();
    db.insert(tags).values({ id: "t1", name: "writing", color: "#ff8800" }).run();
    expect(db.select().from(tags).all()).toEqual([
      { id: "t1", name: "writing", color: "#ff8800", archived: false },
    ]);
  });

  it("rejects a name that differs from another only in case", () => {
    const db = memoryDb();
    db.insert(tags).values({ id: "t1", name: "Writing" }).run();
    expect(violation(() => db.insert(tags).values({ id: "t2", name: "wRITING" }).run())).toMatch(
      /UNIQUE constraint failed/,
    );
  });

  it("rejects a blank name", () => {
    const db = memoryDb();
    expect(violation(() => db.insert(tags).values({ id: "t1", name: "  " }).run())).toContain(
      "tags_name_not_empty",
    );
  });
});

describe("migrations", () => {
  const memoryDb = useMemoryDatabase();

  // Fails when the schema changed but `pnpm db:generate` wasn't run.
  it.each([sessions, tags, settings, meta])(
    "create every column, index and check of %#",
    (table) => {
      const config = getTableConfig(table);
      const db = memoryDb();
      const ddl = db.$client
        .prepare("SELECT group_concat(sql, ';') AS ddl FROM sqlite_master WHERE tbl_name = ?")
        .get(config.name) as { ddl: string };
      const columns = db.$client
        .prepare(`PRAGMA table_info(${config.name})`)
        .all()
        .map((c) => String(c.name));

      expect(columns.sort()).toEqual(config.columns.map((c) => c.name).sort());
      for (const idx of config.indexes) expect(ddl.ddl).toContain(`\`${idx.config.name}\``);
      for (const chk of config.checks) expect(ddl.ddl).toContain(`"${chk.name}"`);

      const foreignKeys = db.$client
        .prepare(`PRAGMA foreign_key_list(${config.name})`)
        .all()
        .map(
          (fk) =>
            `${String(fk.from)}->${String(fk.table)}.${String(fk.to)} ${String(fk.on_delete)}`,
        );
      expect(foreignKeys).toEqual(
        config.foreignKeys.map((fk) => {
          const ref = fk.reference();
          const target = getTableConfig(ref.foreignTable).name;
          return `${ref.columns[0]?.name}->${target}.${ref.foreignColumns[0]?.name} ${fk.onDelete?.toUpperCase()}`;
        }),
      );
    },
  );
});
