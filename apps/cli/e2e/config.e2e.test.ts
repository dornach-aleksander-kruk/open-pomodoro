import { describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";

describe("pomo config", () => {
  const dataDir = useDataDirs();

  it("keeps a setting between runs and uses it", async () => {
    const dir = dataDir();
    expect(await runPomo(["config", "set", "focusMinutes", "50"], { dataDir: dir })).toEqual({
      code: 0,
      stdout: "focusMinutes = 50\n",
      stderr: "",
    });
    expect((await runPomo(["config", "get", "focusMinutes"], { dataDir: dir })).stdout).toBe(
      "50\n",
    );
    expect((await runPomo(["start"], { dataDir: dir })).stdout).toBe("Focus started · 50:00\n");
    const status = JSON.parse((await runPomo(["status", "--json"], { dataDir: dir })).stdout) as {
      today: { goal: number };
    };
    expect(status.today.goal).toBe(16);
  });

  it("changes the daily goal shown by status", async () => {
    const dir = dataDir();
    await runPomo(["config", "set", "dailyGoal", "6"], { dataDir: dir });
    expect((await runPomo(["status"], { dataDir: dir })).stdout).toContain("Today: 0/6\n");
    await runPomo(["config", "reset"], { dataDir: dir });
    expect((await runPomo(["status"], { dataDir: dir })).stdout).toContain("Today: 0/16\n");
  });

  it("rejects an invalid value with exit code 1", async () => {
    const result = await runPomo(["config", "set", "dayStartsAt", "25:00"], { dataDir: dataDir() });
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^pomo: dayStartsAt: /);
  });
});
