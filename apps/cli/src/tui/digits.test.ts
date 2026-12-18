import { describe, expect, it } from "vitest";
import { bigClock, goalDots, progressBar } from "./digits.js";

describe("bigClock", () => {
  it("draws a clock in five rows of equal width", () => {
    expect(bigClock("1:07")).toEqual([
      "  ██        ██████  ██████",
      "████    ██  ██  ██      ██",
      "  ██        ██  ██      ██",
      "  ██    ██  ██  ██      ██",
      "██████      ██████      ██",
    ]);
  });

  it("has a glyph for every digit and leaves out unknown characters", () => {
    const widths = new Set([..."0123456789"].flatMap((d) => bigClock(d).map((row) => row.length)));
    expect([...widths]).toEqual([6]);
    expect(bigClock("x")).toEqual(["", "", "", "", ""]);
  });
});

describe("progressBar", () => {
  it.each([
    [0, "", "────"],
    [0.5, "━━", "──"],
    [1, "━━━━", ""],
    [2, "━━━━", ""],
    [-1, "", "────"],
  ])("draws %d", (progress, done, left) => {
    expect(progressBar(progress, 4)).toEqual({ done, left });
  });
});

describe("goalDots", () => {
  it("fills one dot per session, up to the goal", () => {
    expect(goalDots(1, 3)).toBe("●○○");
    expect(goalDots(5, 3)).toBe("●●●");
  });
});
