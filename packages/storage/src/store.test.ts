import { existsSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SETTINGS, pauseSession, resumeSession, startSession } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { StorageError } from "./errors.js";
import { DATABASE_FILE } from "./paths.js";
import { openDatabase } from "./database.js";
import { createStore, openStore, type Store } from "./store.js";
import { MINUTE, T0, useTempDirs } from "./test-helpers.js";

const start = (id: string, now: number) =>
  startSession({ id, kind: "focus", now, settings: DEFAULT_SETTINGS });

describe("openStore", () => {
  const tempDir = useTempDirs();
  const open: Store[] = [];
  const openIn = (dataDir: string) => {
    const store = openStore({ dataDir });
    open.push(store);
    return store;
  };
  const closeAll = () => {
    for (const store of open.splice(0)) store.close();
  };

  it("creates the data folder and a migrated database in it", () => {
    const dataDir = join(tempDir(), "nested", "pomo");
    try {
      const store = openIn(dataDir);
      expect(store.path).toBe(join(dataDir, DATABASE_FILE));
      expect(existsSync(store.path)).toBe(true);
      expect(store.settings.load()).toEqual(DEFAULT_SETTINGS);
      store.meta.set("k", "v");
      expect(store.tags.list()).toEqual([]);
      expect(store.sessions.listAll()).toEqual([]);
    } finally {
      closeAll();
    }
  });

  it("uses POMO_DATA_DIR when no folder is given", () => {
    const dataDir = tempDir();
    const previous = process.env.POMO_DATA_DIR;
    process.env.POMO_DATA_DIR = dataDir;
    try {
      const store = openStore();
      open.push(store);
      expect(store.path).toBe(join(dataDir, DATABASE_FILE));
    } finally {
      if (previous === undefined) delete process.env.POMO_DATA_DIR;
      else process.env.POMO_DATA_DIR = previous;
      closeAll();
    }
  });

  it("keeps data between openings", () => {
    const dataDir = tempDir();
    try {
      openIn(dataDir).settings.set("dailyGoal", 9);
      closeAll();
      expect(openIn(dataDir).settings.load().dailyGoal).toBe(9);
    } finally {
      closeAll();
    }
  });

  // The TUI keeps the database open while `pomo pause` runs in another process.
  it("lets two connections share one timer", () => {
    const dataDir = tempDir();
    try {
      const tui = openIn(dataDir);
      const cli = openIn(dataDir);

      tui.sessions.insert(start("s1", T0));
      const seen = cli.sessions.findActive();
      expect(seen?.id).toBe("s1");

      cli.sessions.update(pauseSession(seen!, T0 + MINUTE));
      expect(tui.sessions.findActive()?.status).toBe("paused");

      tui.sessions.update(resumeSession(tui.sessions.findActive()!, T0 + 2 * MINUTE));
      expect(cli.sessions.findActive()).toMatchObject({ status: "running", pausedTotalMs: MINUTE });

      // Both try to start a timer: the second one loses.
      expect(() => cli.sessions.insert(start("s2", T0 + 3 * MINUTE))).toThrow(StorageError);
    } finally {
      closeAll();
    }
  });

  it("migrates a database opened by two connections at once only once", () => {
    const dataDir = tempDir();
    try {
      const a = openIn(dataDir);
      const b = openIn(dataDir);
      const count = (s: Store) =>
        s.db.$client.prepare("SELECT count(*) AS n FROM __drizzle_migrations").get();
      expect(count(a)).toEqual({ n: 1 });
      expect(count(b)).toEqual({ n: 1 });
    } finally {
      closeAll();
    }
  });
});

describe("createStore", () => {
  it("wraps an open database, in memory by default", () => {
    const store = createStore(openDatabase(":memory:"));
    expect(store.path).toBe(":memory:");
    store.tags.insert({ id: "t1", name: "a", color: null, archived: false });
    expect(store.tags.list()).toHaveLength(1);
    store.close();
    expect(() => store.tags.list()).toThrow();
  });
});
