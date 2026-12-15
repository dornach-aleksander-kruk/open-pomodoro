import { describe, expect, it } from "vitest";
import { planNext } from "./cycle.js";
import type { Session, SessionKind, SessionStatus } from "./session.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { finished, MINUTE, T0 } from "./test-helpers.js";

const TODAY = "2026-03-10"; // T0 is 2026-03-10 09:00
const settings = DEFAULT_SETTINGS;

/** Builds a day of sessions, 30 minutes apart, from a compact script like "F F s F". */
function day(script: string, start = T0): Session[] {
  const codes: Record<string, [SessionKind, SessionStatus]> = {
    F: ["focus", "completed"],
    X: ["focus", "abandoned"],
    s: ["short_break", "completed"],
    S: ["short_break", "skipped"],
    l: ["long_break", "completed"],
    L: ["long_break", "skipped"],
  };
  return script
    .split(" ")
    .filter(Boolean)
    .map((code, i) => {
      const [kind, status] = codes[code]!;
      return finished({ kind, status, startedAt: start + i * 30 * MINUTE });
    });
}

describe("planNext", () => {
  it("starts with focus on an empty day", () => {
    expect(planNext([], settings, TODAY)).toEqual({
      nextKind: "focus",
      completedSinceLongBreak: 0,
      untilLongBreak: 4,
    });
  });

  it("suggests a short break after a completed focus session", () => {
    expect(planNext(day("F"), settings, TODAY)).toEqual({
      nextKind: "short_break",
      completedSinceLongBreak: 1,
      untilLongBreak: 3,
    });
  });

  it("suggests focus after any break", () => {
    expect(planNext(day("F s"), settings, TODAY).nextKind).toBe("focus");
    expect(planNext(day("F S"), settings, TODAY).nextKind).toBe("focus");
  });

  it("suggests a long break after every 4th completed focus session", () => {
    expect(planNext(day("F s F s F s F"), settings, TODAY)).toEqual({
      nextKind: "long_break",
      completedSinceLongBreak: 4,
      untilLongBreak: 0,
    });
  });

  it("resets the cycle after a long break, even a skipped one", () => {
    expect(planNext(day("F s F s F s F l"), settings, TODAY)).toEqual({
      nextKind: "focus",
      completedSinceLongBreak: 0,
      untilLongBreak: 4,
    });
    expect(planNext(day("F s F s F s F L F"), settings, TODAY)).toMatchObject({
      nextKind: "short_break",
      completedSinceLongBreak: 1,
    });
  });

  it("keeps offering a long break every 4 if the user takes short ones instead", () => {
    const script = "F s F s F s F s F s F s F s F";
    expect(planNext(day(script), settings, TODAY)).toMatchObject({
      nextKind: "long_break",
      completedSinceLongBreak: 8,
    });
  });

  it("does not count abandoned focus sessions and suggests focus after them", () => {
    expect(planNext(day("F s X"), settings, TODAY)).toEqual({
      nextKind: "focus",
      completedSinceLongBreak: 1,
      untilLongBreak: 3,
    });
    expect(planNext(day("F s F s F s X"), settings, TODAY).nextKind).toBe("focus");
  });

  it("follows longBreakEvery", () => {
    const every2 = { ...settings, longBreakEvery: 2 };
    expect(planNext(day("F s F"), every2, TODAY).nextKind).toBe("long_break");
    const every1 = { ...settings, longBreakEvery: 1 };
    expect(planNext(day("F"), every1, TODAY).nextKind).toBe("long_break");
  });

  it("orders sessions by start time, whatever the input order", () => {
    expect(planNext(day("F s F").reverse(), settings, TODAY)).toMatchObject({
      nextKind: "short_break",
      completedSinceLongBreak: 2,
    });
  });

  it("starts a fresh cycle on a new day", () => {
    const yesterday = day("F s F s F", T0 - 24 * 60 * MINUTE);
    expect(planNext(yesterday, settings, TODAY)).toEqual({
      nextKind: "focus",
      completedSinceLongBreak: 0,
      untilLongBreak: 4,
    });
  });

  it("counts late-night sessions toward the previous day", () => {
    // 02:00 on 11 March belongs to 10 March when the day starts at 04:00
    const lateNight = finished({ startedAt: new Date(2026, 2, 11, 2, 0).getTime() });
    expect(planNext([...day("F s F"), lateNight], settings, TODAY)).toMatchObject({
      nextKind: "short_break",
      completedSinceLongBreak: 3,
    });
  });

  it("ignores sessions that are still active", () => {
    const running = finished({ status: "running", endedAt: null, startedAt: T0 + 60 * MINUTE });
    expect(planNext([...day("F"), running], settings, TODAY).nextKind).toBe("short_break");
  });
});
