import { join } from "node:path";
import {
  type BackupData,
  DEFAULT_SETTINGS,
  parseBackup,
  type Session,
  serializeBackup,
  startSession,
  type Tag,
} from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { importBackup, readBackupData } from "./backup.js";
import { openDatabase } from "./database.js";
import { StorageError } from "./errors.js";
import { createSessionRepository } from "./sessions.js";
import { createSettingsRepository } from "./settings.js";
import { createTagRepository } from "./tags.js";
import { MINUTE, T0, useMemoryDatabase, useTempDirs } from "./test-helpers.js";

const tag = (id: string, name: string, overrides: Partial<Tag> = {}): Tag => ({
  id,
  name,
  color: null,
  archived: false,
  ...overrides,
});

const session = (id: string, startedAt: number, overrides: Partial<Session> = {}): Session => ({
  id,
  kind: "focus",
  status: "completed",
  plannedMs: 25 * MINUTE,
  startedAt,
  endedAt: startedAt + 25 * MINUTE,
  pausedAt: null,
  pausedTotalMs: 0,
  tagId: null,
  note: null,
  interruptionsInternal: 0,
  interruptionsExternal: 0,
  ...overrides,
});

const backup = (overrides: Partial<BackupData> = {}): BackupData => ({
  settings: DEFAULT_SETTINGS,
  tags: [],
  sessions: [],
  ...overrides,
});

describe("backup", () => {
  const memoryDb = useMemoryDatabase();
  const tempDir = useTempDirs();

  const setup = () => {
    const db = memoryDb();
    return {
      db,
      sessions: createSessionRepository(db),
      tags: createTagRepository(db),
      settings: createSettingsRepository(db),
    };
  };

  describe("readBackupData", () => {
    it("reads settings, all tags and only finished sessions", () => {
      const { db, sessions, tags, settings } = setup();
      settings.set("dailyGoal", 8);
      tags.insert(tag("t1", "writing"));
      tags.insert(tag("t2", "old", { archived: true }));
      sessions.insert(session("s1", T0, { tagId: "t1" }));
      sessions.insert(
        startSession({
          id: "now",
          kind: "focus",
          now: T0 + 60 * MINUTE,
          settings: DEFAULT_SETTINGS,
        }),
      );

      expect(readBackupData(db)).toEqual({
        settings: { ...DEFAULT_SETTINGS, dailyGoal: 8 },
        tags: [tag("t2", "old", { archived: true }), tag("t1", "writing")],
        sessions: [session("s1", T0, { tagId: "t1" })],
      });
    });
  });

  it("restores an exported file into an empty database exactly (round trip)", () => {
    const source = setup();
    source.settings.set("focusMinutes", 50);
    source.tags.insert(tag("t1", "writing", { color: "#112233" }));
    source.sessions.insert(
      session("s1", T0, { tagId: "t1", note: "draft", interruptionsExternal: 2 }),
    );
    source.sessions.insert(
      session("s2", T0 + 30 * MINUTE, {
        kind: "short_break",
        status: "skipped",
        plannedMs: 5 * MINUTE,
        endedAt: T0 + 31 * MINUTE,
      }),
    );

    const file = serializeBackup(readBackupData(source.db), T0 + 120 * MINUTE);
    const parsed = parseBackup(file);
    if (!parsed.ok) throw new Error(parsed.error);

    const target = setup();
    importBackup(target.db, parsed.value, "replace");

    expect(readBackupData(target.db)).toEqual(readBackupData(source.db));
  });

  describe("merge", () => {
    it("adds new data and updates what matches by id", () => {
      const { db, sessions, tags } = setup();
      tags.insert(tag("t1", "writing"));
      sessions.insert(session("s1", T0, { note: "old" }));

      const summary = importBackup(
        db,
        backup({
          tags: [tag("t1", "writing", { color: "#abcdef" }), tag("t2", "reading")],
          sessions: [
            session("s1", T0, { note: "new" }),
            session("s2", T0 + 60 * MINUTE, { tagId: "t2" }),
          ],
        }),
        "merge",
      );

      expect(summary).toEqual({
        tagsAdded: 1,
        tagsUpdated: 1,
        tagsMatchedByName: 0,
        sessionsAdded: 1,
        sessionsUpdated: 1,
        settingsReplaced: false,
      });
      expect(tags.findById("t1")?.color).toBe("#abcdef");
      expect(sessions.findById("s1")?.note).toBe("new");
      expect(sessions.findById("s2")?.tagId).toBe("t2");
    });

    it("merges a backup tag into an existing tag with the same name", () => {
      const { db, sessions, tags } = setup();
      tags.insert(tag("local", "Writing"));

      const summary = importBackup(
        db,
        backup({
          tags: [tag("remote", "writing")],
          sessions: [session("s1", T0, { tagId: "remote" })],
        }),
        "merge",
      );

      expect(summary.tagsMatchedByName).toBe(1);
      expect(tags.list().map((t) => t.id)).toEqual(["local"]);
      expect(sessions.findById("s1")?.tagId).toBe("local");
    });

    it("keeps local settings, other data and the running timer", () => {
      const { db, sessions, settings } = setup();
      settings.set("dailyGoal", 8);
      sessions.insert(session("mine", T0 - 60 * MINUTE));
      const running = startSession({
        id: "run",
        kind: "focus",
        now: T0 + 120 * MINUTE,
        settings: DEFAULT_SETTINGS,
      });
      sessions.insert(running);

      importBackup(
        db,
        backup({ settings: { ...DEFAULT_SETTINGS, dailyGoal: 3 }, sessions: [session("s1", T0)] }),
        "merge",
      );

      expect(settings.load().dailyGoal).toBe(8);
      expect(sessions.listAll().map((s) => s.id)).toEqual(["mine", "s1", "run"]);
      expect(sessions.findActive()).toEqual(running);
    });

    it("changes nothing when any part fails", () => {
      const { db, sessions, tags } = setup();
      tags.insert(tag("t1", "a"));

      // t2 and s1 are written before s2 fails on its unknown tag.
      const attempt = () =>
        importBackup(
          db,
          backup({
            tags: [tag("t1", "renamed"), tag("t2", "b")],
            sessions: [session("s1", T0), session("s2", T0 + 60 * MINUTE, { tagId: "missing" })],
          }),
          "merge",
        );

      expect(attempt).toThrow(StorageError);
      expect(attempt).toThrow(/^Import failed, nothing was changed: .*FOREIGN KEY/);
      expect(tags.list({ includeArchived: true })).toEqual([tag("t1", "a")]);
      expect(sessions.listAll()).toEqual([]);
    });

    it("fails when an updated tag takes the name of another tag", () => {
      const { db, tags } = setup();
      tags.insert(tag("t1", "a"));
      tags.insert(tag("t2", "b"));
      expect(() => importBackup(db, backup({ tags: [tag("t2", "A")] }), "merge")).toThrow(
        /UNIQUE constraint failed/,
      );
      expect(tags.findById("t2")?.name).toBe("b");
    });
  });

  describe("replace", () => {
    it("makes the database exactly the backup", () => {
      const { db, sessions, tags, settings } = setup();
      settings.set("dailyGoal", 8);
      tags.insert(tag("t1", "gone"));
      sessions.insert(session("old", T0 - 60 * MINUTE, { tagId: "t1" }));
      sessions.insert(
        startSession({ id: "run", kind: "focus", now: T0, settings: DEFAULT_SETTINGS }),
      );

      const summary = importBackup(
        db,
        backup({
          settings: { ...DEFAULT_SETTINGS, focusMinutes: 45 },
          tags: [tag("t2", "new")],
          sessions: [session("s1", T0, { tagId: "t2" })],
        }),
        "replace",
      );

      expect(summary).toMatchObject({ tagsAdded: 1, sessionsAdded: 1, settingsReplaced: true });
      expect(readBackupData(db)).toEqual({
        settings: { ...DEFAULT_SETTINGS, focusMinutes: 45 },
        tags: [tag("t2", "new")],
        sessions: [session("s1", T0, { tagId: "t2" })],
      });
      expect(sessions.findActive()).toBeUndefined();
    });

    it("keeps the old data when the backup can't be written", () => {
      const { db, sessions } = setup();
      sessions.insert(session("old", T0));

      expect(() =>
        importBackup(
          db,
          backup({ sessions: [session("s1", T0, { tagId: "missing" })] }),
          "replace",
        ),
      ).toThrow(/FOREIGN KEY/);
      expect(sessions.listAll().map((s) => s.id)).toEqual(["old"]);
    });
  });

  it("imports into a database file that another connection reads", () => {
    const path = join(tempDir(), "pomo.sqlite");
    const writer = openDatabase(path);
    const reader = openDatabase(path);
    try {
      importBackup(
        writer,
        backup({ sessions: [session("s1", T0), session("s2", T0 + 60 * MINUTE)] }),
        "merge",
      );
      expect(
        createSessionRepository(reader)
          .listAll()
          .map((s) => s.id),
      ).toEqual(["s1", "s2"]);
    } finally {
      writer.$client.close();
      reader.$client.close();
    }
  });
});
