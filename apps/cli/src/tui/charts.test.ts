import { addDays, type DaySummary } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { goalBar, heatmap, heatmapStart, shade } from "./charts.js";

const day = (key: string, completedFocus = 0, goal = 6): DaySummary => ({
  day: key,
  completedFocus,
  abandonedFocus: 0,
  focusMs: 0,
  breakMs: 0,
  interruptionsInternal: 0,
  interruptionsExternal: 0,
  goal,
  goalMet: completedFocus >= goal,
});

describe("goalBar", () => {
  it.each([
    [0, 4, 8, "    │    "],
    [2, 4, 8, "██  │    "],
    [4, 4, 8, "████│    "],
    [8, 4, 8, "████│████"],
    [4, 4, 4, "████████│"],
    [1, 100, 100, "█       │"],
  ])("draws %d of a goal of %d", (count, goal, max, bar) => {
    expect(goalBar(count, goal, max, 8)).toBe(bar);
  });
});

it("shade grows with the share of the goal", () => {
  expect([0, 1, 2, 4, 5, 6, 9].map((n) => shade(day("2026-03-10", n))).join("")).toBe("·░▒▓▓██");
});

describe("heatmap", () => {
  it("starts at the beginning of a week, so the last column is this week", () => {
    expect(heatmapStart("2026-03-10", 1, 1)).toBe("2026-03-09");
    expect(heatmapStart("2026-03-10", 3, 0)).toBe("2026-02-22");
  });

  it("has a column per week, month names, and no cells after today", () => {
    const start = heatmapStart("2026-03-10", 7, 1);
    const days = Array.from({ length: 44 }, (_, i) => day(addDays(start, i), i === 43 ? 6 : 0));
    const { months, rows } = heatmap(days);
    expect(months).toBe("Jan Feb   Mar");
    expect(rows).toHaveLength(7);
    expect(rows[0]).toBe("· · · · · · ·");
    expect(rows[1]).toBe("· · · · · · █");
    expect(rows[2]).toBe("· · · · · ·  ");
  });

  it("leaves out a month name that has no room", () => {
    const days = Array.from({ length: 14 }, (_, i) => day(addDays("2026-01-26", i)));
    expect(heatmap(days).months).toBe("Jan");
  });
});
