import { describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";

interface StatusJson {
  state: string;
  kind: string | null;
  remainingMs: number | null;
  tag: string | null;
  today: { completedFocus: number };
}

describe("timer commands", () => {
  const dataDir = useDataDirs();

  it("starts a session in one process and shows it from another", async () => {
    const dir = dataDir();
    const start = await runPomo(["start", "--tag", "writing", "--minutes", "50"], {
      dataDir: dir,
    });
    expect(start).toEqual({
      code: 0,
      stdout: "Focus started · 50:00 · writing (new tag)\n",
      stderr: "",
    });

    const status = await runPomo(["status", "--json"], { dataDir: dir });
    const json = JSON.parse(status.stdout) as StatusJson;
    expect(json).toMatchObject({ state: "running", kind: "focus", tag: "writing" });
    expect(json.remainingMs).toBeGreaterThan(49 * 60_000);
    expect(json.remainingMs).toBeLessThanOrEqual(50 * 60_000);
  });

  it("pauses, resumes and abandons across processes", async () => {
    const dir = dataDir();
    await runPomo(["start"], { dataDir: dir });

    const pause = await runPomo(["pause"], { dataDir: dir });
    expect(pause.code).toBe(0);
    expect(pause.stdout).toMatch(/^Focus paused · (25:00|24:59) left\n$/);
    expect((await runPomo(["status"], { dataDir: dir })).stdout).toMatch(/^Focus · paused · /);

    expect((await runPomo(["resume"], { dataDir: dir })).stdout).toMatch(/^Focus resumed · /);

    const abandon = await runPomo(["abandon"], { dataDir: dir });
    expect(abandon.stdout).toBe(
      "Focus abandoned after 0m. It doesn't count toward today's goal.\n",
    );
    const json = JSON.parse(
      (await runPomo(["status", "--json"], { dataDir: dir })).stdout,
    ) as StatusJson;
    expect(json).toMatchObject({ state: "idle", today: { completedFocus: 0 } });
  });

  it("refuses a second timer started from another process", async () => {
    const dir = dataDir();
    await runPomo(["start"], { dataDir: dir });
    const second = await runPomo(["start"], { dataDir: dir });
    expect(second.code).toBe(1);
    expect(second.stdout).toBe("");
    expect(second.stderr).toMatch(/^pomo: A focus session is already running/);
  });

  it("skips a break", async () => {
    const dir = dataDir();
    await runPomo(["start", "--kind", "short"], { dataDir: dir });
    expect((await runPomo(["skip"], { dataDir: dir })).stdout).toBe(
      "Short break skipped · next: focus\n",
    );
  });

  it("exits with 1 and a message when there is nothing to pause", async () => {
    const result = await runPomo(["pause"], { dataDir: dataDir() });
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "pomo: Nothing to pause: no session is running\n",
    });
  });
});
