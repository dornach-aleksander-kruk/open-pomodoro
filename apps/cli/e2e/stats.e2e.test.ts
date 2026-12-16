import { describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";

describe("pomo stats", () => {
  const dataDir = useDataDirs();

  it("counts sessions logged by other commands", async () => {
    const dir = dataDir();
    await runPomo(["start", "--tag", "writing"], { dataDir: dir });
    await runPomo(["abandon"], { dataDir: dir });

    const result = await runPomo(["stats", "--json"], { dataDir: dir });
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      summary: { completedFocus: 0, abandonedFocus: 1, days: 1 },
      streak: { current: 0, longest: 0 },
    });

    const text = await runPomo(["stats"], { dataDir: dir });
    expect(text.stdout).toContain("Focus sessions: 0 completed, 1 abandoned (0% completed)\n");
  });

  it("shows a week of days", async () => {
    const result = await runPomo(["stats", "--week"], { dataDir: dataDir() });
    expect(result.code).toBe(0);
    expect(result.stdout.match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{4}-\d{2}-\d{2}/gm)).toHaveLength(
      7,
    );
  });

  it("rejects an invalid range", async () => {
    const result = await runPomo(["stats", "--from", "yesterday"], { dataDir: dataDir() });
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "pomo: Invalid date yesterday: expected YYYY-MM-DD\n",
    });
  });
});
