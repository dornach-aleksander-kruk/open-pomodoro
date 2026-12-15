import { describe, expect, it } from "vitest";
import { addDays } from "./calendar.js";
import type { Session } from "./session.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { goalStreak, summarizeDays, summarizeRange, summarizeTags } from "./stats.js";
import { finished, MINUTE, T0 } from "./test-helpers.js";

const DAY = 24 * 60 * MINUTE;
const settings = { ...DEFAULT_SETTINGS, dailyGoal: 3 };

/** `count` completed focus sessions on the day `offset` days after 2026-03-10. */
function focusDay(offset: number, count: number, extra: Partial<Session> = {}): Session[] {
  return Array.from({ length: count }, (_, i) =>
    finished({ startedAt: T0 + offset * DAY + i * 30 * MINUTE, ...extra }),
  );
}

describe("summarizeDays", () => {
  it("returns one empty summary per day when there are no sessions", () => {
    const days = summarizeDays([], { from: "2026-03-09", to: "2026-03-11" }, settings);
    expect(days.map((d) => d.day)).toEqual(["2026-03-09", "2026-03-10", "2026-03-11"]);
    expect(days[0]).toEqual({
      day: "2026-03-09",
      completedFocus: 0,
      abandonedFocus: 0,
      focusMs: 0,
      breakMs: 0,
      interruptionsInternal: 0,
      interruptionsExternal: 0,
      goal: 3,
      goalMet: false,
    });
  });

  it("counts completed and abandoned focus, focus time, break time and interruptions", () => {
    const sessions = [
      finished({ interruptionsInternal: 1 }),
      finished({ kind: "short_break", startedAt: T0 + 25 * MINUTE }),
      finished({
        status: "abandoned",
        startedAt: T0 + 30 * MINUTE,
        endedAt: T0 + 40 * MINUTE,
        interruptionsExternal: 2,
      }),
      finished({
        kind: "long_break",
        status: "skipped",
        startedAt: T0 + 41 * MINUTE,
        endedAt: T0 + 44 * MINUTE,
      }),
    ];
    const [day] = summarizeDays(sessions, { from: "2026-03-10", to: "2026-03-10" }, settings);
    expect(day).toMatchObject({
      completedFocus: 1,
      abandonedFocus: 1,
      focusMs: 25 * MINUTE,
      breakMs: 8 * MINUTE,
      interruptionsInternal: 1,
      interruptionsExternal: 2,
      goalMet: false,
    });
  });

  it("excludes pauses from time", () => {
    const paused = finished({ pausedTotalMs: 10 * MINUTE, endedAt: T0 + 35 * MINUTE });
    const [day] = summarizeDays([paused], { from: "2026-03-10", to: "2026-03-10" }, settings);
    expect(day?.focusMs).toBe(25 * MINUTE);
  });

  it("marks the goal as met once completed focus reaches it", () => {
    const days = summarizeDays(
      [...focusDay(0, 2), ...focusDay(1, 3), ...focusDay(2, 4)],
      { from: "2026-03-10", to: "2026-03-12" },
      settings,
    );
    expect(days.map((d) => d.goalMet)).toEqual([false, true, true]);
  });

  it("ignores active sessions and sessions outside the range", () => {
    const sessions = [
      finished({ status: "running", endedAt: null }),
      ...focusDay(-1, 1),
      ...focusDay(1, 1),
    ];
    const [day] = summarizeDays(sessions, { from: "2026-03-10", to: "2026-03-10" }, settings);
    expect(day?.completedFocus).toBe(0);
  });

  it("assigns late-night sessions to the previous day", () => {
    const lateNight = finished({ startedAt: new Date(2026, 2, 11, 1, 0).getTime() });
    const days = summarizeDays([lateNight], { from: "2026-03-10", to: "2026-03-11" }, settings);
    expect(days.map((d) => d.completedFocus)).toEqual([1, 0]);
  });
});

describe("summarizeRange", () => {
  it("adds up days and computes averages and rates", () => {
    const sessions = [
      ...focusDay(0, 4, { interruptionsInternal: 1 }),
      ...focusDay(1, 1),
      finished({
        status: "abandoned",
        startedAt: T0 + DAY + 60 * MINUTE,
        endedAt: T0 + DAY + 65 * MINUTE,
      }),
    ];
    const days = summarizeDays(sessions, { from: "2026-03-10", to: "2026-03-14" }, settings);
    const range = summarizeRange(days);
    expect(range).toMatchObject({
      days: 5,
      completedFocus: 5,
      abandonedFocus: 1,
      focusMs: 5 * 25 * MINUTE,
      interruptionsInternal: 4,
      daysGoalMet: 1,
      averagePerDay: 1,
      completionRate: 5 / 6,
    });
    expect(range.bestDay?.day).toBe("2026-03-10");
  });

  it("handles an empty range", () => {
    expect(summarizeRange([])).toMatchObject({
      days: 0,
      completedFocus: 0,
      averagePerDay: 0,
      completionRate: null,
      bestDay: null,
    });
  });

  it("has no best day and no completion rate when nothing was attempted", () => {
    const days = summarizeDays([], { from: "2026-03-10", to: "2026-03-11" }, settings);
    expect(summarizeRange(days)).toMatchObject({ completionRate: null, bestDay: null });
  });
});

describe("summarizeTags", () => {
  it("groups completed focus sessions by tag, the busiest first", () => {
    const sessions = [
      finished({ tagId: "writing" }),
      finished({ tagId: "code" }),
      finished({ tagId: "code" }),
      finished({ tagId: null }),
      finished({ tagId: "code", status: "abandoned", endedAt: T0 + MINUTE }),
      finished({ tagId: "writing", kind: "short_break" }),
    ];
    expect(summarizeTags(sessions)).toEqual([
      { tagId: "code", completedFocus: 2, focusMs: 50 * MINUTE },
      { tagId: "writing", completedFocus: 1, focusMs: 25 * MINUTE },
      { tagId: null, completedFocus: 1, focusMs: 25 * MINUTE },
    ]);
  });

  it("breaks ties by focus time", () => {
    const sessions = [
      finished({ tagId: "short", plannedMs: 10 * MINUTE }),
      finished({ tagId: "long", plannedMs: 50 * MINUTE }),
    ];
    expect(summarizeTags(sessions).map((t) => t.tagId)).toEqual(["long", "short"]);
  });

  it("returns nothing without sessions", () => {
    expect(summarizeTags([])).toEqual([]);
  });
});

describe("goalStreak", () => {
  const today = (offset: number) => addDays("2026-03-10", offset);

  it("is zero without history", () => {
    expect(goalStreak([], "2026-03-10", settings)).toEqual({ current: 0, longest: 0 });
  });

  it("counts consecutive days with the goal met, including today", () => {
    const sessions = [...focusDay(0, 3), ...focusDay(1, 3), ...focusDay(2, 5)];
    expect(goalStreak(sessions, today(2), settings)).toEqual({ current: 3, longest: 3 });
  });

  it("does not break the streak while today is still in progress", () => {
    const sessions = [...focusDay(0, 3), ...focusDay(1, 3), ...focusDay(2, 1)];
    expect(goalStreak(sessions, today(2), settings)).toEqual({ current: 2, longest: 2 });
  });

  it("breaks the streak after a missed day", () => {
    const sessions = [...focusDay(0, 3), ...focusDay(1, 3), ...focusDay(2, 1)];
    expect(goalStreak(sessions, today(3), settings)).toEqual({ current: 0, longest: 2 });
  });

  it("remembers the longest streak", () => {
    const sessions = [
      ...focusDay(0, 3),
      ...focusDay(1, 3),
      ...focusDay(2, 3),
      // 2026-03-13 missed
      ...focusDay(4, 3),
    ];
    expect(goalStreak(sessions, today(4), settings)).toEqual({ current: 1, longest: 3 });
  });

  it("ignores sessions dated in the future", () => {
    expect(goalStreak(focusDay(5, 3), today(0), settings)).toEqual({ current: 0, longest: 0 });
  });
});
