import { afterEach, describe, expect, it, vi } from "vitest";
import { noColor, Text } from "./text.js";

describe("noColor", () => {
  it("is on for any value but an empty one", () => {
    expect(noColor({ NO_COLOR: "1" })).toBe(true);
    expect(noColor({ NO_COLOR: "0" })).toBe(true);
    expect(noColor({ NO_COLOR: "" })).toBe(false);
    expect(noColor({})).toBe(false);
  });
});

describe("Text", () => {
  afterEach(() => vi.unstubAllEnvs());
  const styled = { color: "red", backgroundColor: "blue", bold: true, inverse: true } as const;

  it("passes everything to Ink normally", () => {
    vi.stubEnv("NO_COLOR", "");
    expect(Text({ ...styled, children: "x" }).props).toEqual({ ...styled, children: "x" });
    expect(Text({ children: "x" }).props).toEqual({ children: "x" });
  });

  it("drops only the colors with NO_COLOR", () => {
    vi.stubEnv("NO_COLOR", "1");
    expect(Text({ ...styled, children: "x" }).props).toEqual({
      bold: true,
      inverse: true,
      children: "x",
    });
  });
});
