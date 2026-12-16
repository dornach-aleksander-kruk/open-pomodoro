import { describe, expect, it } from "vitest";
import { formatClock, formatMinutes, kindLabel } from "./format.js";

describe("formatClock", () => {
  it.each([
    [25 * 60_000, "25:00"],
    [25 * 60_000 - 500, "25:00"],
    [61_000, "1:01"],
    [999, "0:01"],
    [0, "0:00"],
    [-5_000, "0:00"],
    [90 * 60_000 + 5_000, "1:30:05"],
  ])("formats %d ms as %s", (ms, text) => {
    expect(formatClock(ms)).toBe(text);
  });
});

describe("formatMinutes", () => {
  it.each([
    [0, "0m"],
    [25 * 60_000, "25m"],
    [65 * 60_000, "1h 05m"],
    [29_999, "0m"],
    [30_000, "1m"],
  ])("formats %d ms as %s", (ms, text) => {
    expect(formatMinutes(ms)).toBe(text);
  });
});

describe("kindLabel", () => {
  it("names each kind", () => {
    expect([kindLabel("focus"), kindLabel("short_break"), kindLabel("long_break")]).toEqual([
      "Focus",
      "Short break",
      "Long break",
    ]);
  });
});
