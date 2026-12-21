import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import envPaths from "env-paths";
import { describe, expect, it } from "vitest";
import { DATABASE_FILE, prepareDatabasePath, resolveDataDir } from "./paths.js";
import { useTempDirs } from "./test-helpers.js";

describe("resolveDataDir", () => {
  it("uses POMO_DATA_DIR when set", () => {
    expect(resolveDataDir({ POMO_DATA_DIR: "/srv/pomo" })).toBe(resolve("/srv/pomo"));
  });

  it("resolves a relative POMO_DATA_DIR against the working directory", () => {
    expect(resolveDataDir({ POMO_DATA_DIR: "data" })).toBe(resolve("data"));
  });

  it.each([[""], ["   "], [undefined]])(
    "falls back to the platform data folder for %j",
    (value) => {
      const expected = envPaths("open-pomodoro", { suffix: "" }).data;
      expect(resolveDataDir({ POMO_DATA_DIR: value })).toBe(expected);
      // e.g. ~/.local/share/open-pomodoro, or %LOCALAPPDATA%\open-pomodoro\Data on Windows
      expect(expected).toContain("open-pomodoro");
    },
  );

  it("reads process.env by default", () => {
    const previous = process.env.POMO_DATA_DIR;
    process.env.POMO_DATA_DIR = "/from/env";
    try {
      expect(resolveDataDir()).toBe(resolve("/from/env"));
    } finally {
      if (previous === undefined) delete process.env.POMO_DATA_DIR;
      else process.env.POMO_DATA_DIR = previous;
    }
  });
});

describe("prepareDatabasePath", () => {
  const tempDir = useTempDirs();

  it("creates missing folders and returns the database file path", () => {
    const dataDir = join(tempDir(), "a", "b");
    expect(prepareDatabasePath(dataDir)).toBe(join(dataDir, DATABASE_FILE));
    expect(existsSync(dataDir)).toBe(true);
  });

  it("accepts a folder that already exists", () => {
    const dataDir = tempDir();
    expect(prepareDatabasePath(dataDir)).toBe(join(dataDir, DATABASE_FILE));
  });
});
