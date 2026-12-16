import { DEFAULT_SETTINGS } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { run, useTestContext } from "../test-helpers.js";

describe("pomo config", () => {
  const testContext = useTestContext();

  it("lists every setting, noting the ones changed from the default", async () => {
    const ctx = testContext();
    ctx.store.settings.set("focusMinutes", 50);
    const out = (await run(ctx, "config", "get")).out;
    expect(out).toContain("focusMinutes       50  (default: 25)\n");
    expect(out).toContain("shortBreakMinutes  5\n");
    expect(out.trimEnd().split("\n")).toHaveLength(Object.keys(DEFAULT_SETTINGS).length);
  });

  it("prints all settings as JSON", async () => {
    const out = (await run(testContext(), "config", "get", "--json")).out;
    expect(JSON.parse(out)).toEqual(DEFAULT_SETTINGS);
  });

  it("prints one setting, as text or JSON", async () => {
    const ctx = testContext();
    expect((await run(ctx, "config", "get", "dayStartsAt")).out).toBe("04:00\n");
    expect((await run(ctx, "config", "get", "dayStartsAt", "--json")).out).toBe('"04:00"\n');
  });

  it.each([
    ["focusMinutes", "50", 50],
    ["sound", "off", false],
    ["autoStartBreaks", "yes", true],
    ["dayStartsAt", "05:30", "05:30"],
  ])("sets %s to %s", async (key, raw, value) => {
    const ctx = testContext();
    expect((await run(ctx, "config", "set", key, raw)).out).toBe(`${key} = ${String(value)}\n`);
    expect(ctx.store.settings.load()).toMatchObject({ [key]: value });
  });

  it("rejects an invalid value", async () => {
    const ctx = testContext();
    const result = await run(ctx, "config", "set", "focusMinutes", "0");
    expect(result.code).toBe(1);
    expect(result.err).toMatch(/^pomo: focusMinutes: /);
    expect(ctx.store.settings.load().focusMinutes).toBe(25);
  });

  it("rejects an unknown setting and lists the known ones", async () => {
    for (const args of [
      ["get", "colour"],
      ["set", "colour", "red"],
      ["reset", "colour"],
    ]) {
      const result = await run(testContext(), "config", ...args);
      expect(result.code).toBe(1);
      expect(result.err).toMatch(/^pomo: Unknown setting colour\. Settings: focusMinutes, /);
    }
  });

  it("resets one setting or all of them", async () => {
    const ctx = testContext();
    await run(ctx, "config", "set", "focusMinutes", "50");
    await run(ctx, "config", "set", "dailyGoal", "8");

    expect((await run(ctx, "config", "reset", "focusMinutes")).out).toBe(
      "focusMinutes = 25 (default)\n",
    );
    expect(ctx.store.settings.load().dailyGoal).toBe(8);

    expect((await run(ctx, "config", "reset")).out).toBe(
      "All settings are back to their defaults\n",
    );
    expect(ctx.store.settings.load()).toEqual(DEFAULT_SETTINGS);
  });

  it("is used by the timer right away", async () => {
    const ctx = testContext();
    await run(ctx, "config", "set", "focusMinutes", "45");
    expect((await run(ctx, "start")).out).toBe("Focus started · 45:00\n");
  });
});
