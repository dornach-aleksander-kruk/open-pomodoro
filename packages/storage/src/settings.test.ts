import { DEFAULT_SETTINGS, type SettingKey } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { StorageError } from "./errors.js";
import { settings } from "./schema.js";
import { createSettingsRepository } from "./settings.js";
import { useMemoryDatabase } from "./test-helpers.js";

describe("settings repository", () => {
  const memoryDb = useMemoryDatabase();
  const setup = () => {
    const db = memoryDb();
    return { db, repo: createSettingsRepository(db) };
  };

  it("loads defaults from an empty database", () => {
    expect(setup().repo.load()).toEqual(DEFAULT_SETTINGS);
  });

  it("stores settings over the defaults", () => {
    const { repo } = setup();
    repo.set("focusMinutes", 50);
    repo.set("sound", false);
    repo.set("dayStartsAt", "05:30");
    expect(repo.load()).toEqual({
      ...DEFAULT_SETTINGS,
      focusMinutes: 50,
      sound: false,
      dayStartsAt: "05:30",
    });
  });

  it("overwrites a stored setting", () => {
    const { repo } = setup();
    repo.set("dailyGoal", 10);
    repo.set("dailyGoal", 12);
    expect(repo.load().dailyGoal).toBe(12);
  });

  it("rejects an invalid value", () => {
    const { repo } = setup();
    expect(() => repo.set("focusMinutes", 0)).toThrow(StorageError);
    expect(() => repo.set("focusMinutes", 0)).toThrow(/^focusMinutes: /);
  });

  it("rejects an unknown key", () => {
    const { repo } = setup();
    expect(() => repo.set("colour" as SettingKey, 1 as never)).toThrow(
      new StorageError("Unknown setting colour"),
    );
  });

  it("ignores stored rows that are unknown, not JSON or invalid", () => {
    const { db, repo } = setup();
    db.insert(settings)
      .values([
        { key: "oldSetting", value: "1" },
        { key: "focusMinutes", value: "not json" },
        { key: "dailyGoal", value: "999" },
        { key: "longBreakEvery", value: "3" },
      ])
      .run();
    expect(repo.load()).toEqual({ ...DEFAULT_SETTINGS, longBreakEvery: 3 });
  });

  it("replaces all settings at once", () => {
    const { repo } = setup();
    repo.set("focusMinutes", 50);
    repo.replaceAll({ ...DEFAULT_SETTINGS, dailyGoal: 8 });
    expect(repo.load()).toEqual({ ...DEFAULT_SETTINGS, dailyGoal: 8 });
  });

  it("refuses to replace settings with invalid ones and keeps the old ones", () => {
    const { repo } = setup();
    repo.set("focusMinutes", 50);
    expect(() => repo.replaceAll({ ...DEFAULT_SETTINGS, dailyGoal: -1 })).toThrow(
      /^Invalid settings: /,
    );
    expect(repo.load().focusMinutes).toBe(50);
  });

  it("resets one setting or all of them", () => {
    const { repo } = setup();
    repo.set("focusMinutes", 50);
    repo.set("dailyGoal", 8);

    repo.reset("focusMinutes");
    expect(repo.load()).toEqual({ ...DEFAULT_SETTINGS, dailyGoal: 8 });

    repo.reset();
    expect(repo.load()).toEqual(DEFAULT_SETTINGS);
  });
});
