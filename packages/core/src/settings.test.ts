import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  isSettingKey,
  parseSettings,
  parseSettingValue,
  SETTING_KEYS,
} from "./settings.js";

describe("DEFAULT_SETTINGS", () => {
  it("uses the classic Pomodoro defaults and a goal of 16 sessions", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakEvery: 4,
      dailyGoal: 16,
      autoStartBreaks: false,
      autoStartFocus: false,
      sound: true,
      notifications: true,
      dayStartsAt: "04:00",
      weekStartsOn: 1,
    });
  });

  it("is frozen", () => {
    expect(Object.isFrozen(DEFAULT_SETTINGS)).toBe(true);
  });

  it("lists every key", () => {
    expect(SETTING_KEYS.sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });
});

describe("isSettingKey", () => {
  it.each(["focusMinutes", "dailyGoal", "dayStartsAt"])("accepts %s", (key) => {
    expect(isSettingKey(key)).toBe(true);
  });

  it.each(["nope", "toString", "__proto__", ""])("rejects %j", (key) => {
    expect(isSettingKey(key)).toBe(false);
  });
});

describe("parseSettings", () => {
  it("fills in defaults for empty or missing input", () => {
    expect(parseSettings({})).toEqual({ ok: true, value: DEFAULT_SETTINGS });
    expect(parseSettings(undefined)).toEqual({ ok: true, value: DEFAULT_SETTINGS });
    expect(parseSettings(null)).toEqual({ ok: true, value: DEFAULT_SETTINGS });
  });

  it("keeps stored values and fills the rest", () => {
    const result = parseSettings({ focusMinutes: 50, dailyGoal: 8 });
    expect(result).toEqual({
      ok: true,
      value: { ...DEFAULT_SETTINGS, focusMinutes: 50, dailyGoal: 8 },
    });
  });

  it("drops unknown keys", () => {
    const result = parseSettings({ focusMinutes: 30, legacyOption: true });
    expect(result.ok && result.value).toEqual({ ...DEFAULT_SETTINGS, focusMinutes: 30 });
  });

  it.each([
    [{ focusMinutes: 0 }],
    [{ focusMinutes: 181 }],
    [{ focusMinutes: 25.5 }],
    [{ dailyGoal: "16" }],
    [{ dayStartsAt: "24:00" }],
    [{ dayStartsAt: "4:00" }],
    [{ weekStartsOn: 7 }],
    [{ sound: "yes" }],
  ])("rejects invalid input %j", (input) => {
    const result = parseSettings(input);
    expect(result.ok).toBe(false);
  });

  it("names the invalid field in the error", () => {
    const result = parseSettings({ longBreakEvery: 0 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("longBreakEvery");
  });
});

describe("parseSettingValue", () => {
  it("parses integers", () => {
    expect(parseSettingValue("focusMinutes", "50")).toEqual({ ok: true, value: 50 });
    expect(parseSettingValue("dailyGoal", " 12 ")).toEqual({ ok: true, value: 12 });
  });

  it.each(["abc", "", "12.5", "0", "-5", "1e3"])("rejects %j for an integer setting", (raw) => {
    const result = parseSettingValue("focusMinutes", raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/^focusMinutes: /);
  });

  it.each([
    ["true", true],
    ["on", true],
    ["YES", true],
    ["1", true],
    ["false", false],
    ["off", false],
    ["No", false],
    ["0", false],
  ])("parses %j as %s for a boolean setting", (raw, expected) => {
    expect(parseSettingValue("sound", raw)).toEqual({ ok: true, value: expected });
  });

  it("rejects a non-boolean word for a boolean setting", () => {
    expect(parseSettingValue("autoStartBreaks", "maybe").ok).toBe(false);
  });

  it("validates times of day", () => {
    expect(parseSettingValue("dayStartsAt", "05:30")).toEqual({ ok: true, value: "05:30" });
    expect(parseSettingValue("dayStartsAt", "00:00")).toEqual({ ok: true, value: "00:00" });
    expect(parseSettingValue("dayStartsAt", "5:30").ok).toBe(false);
    expect(parseSettingValue("dayStartsAt", "25:00").ok).toBe(false);
  });
});
