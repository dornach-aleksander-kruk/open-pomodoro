import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";

const session = (id: string, startedAt: string, endedAt: string, tagId: string | null = null) => ({
  id,
  kind: "focus",
  status: "completed",
  plannedMs: 25 * 60_000,
  startedAt,
  endedAt,
  pausedTotalMs: 0,
  tagId,
  note: null,
  interruptionsInternal: 0,
  interruptionsExternal: 0,
});

/** A backup written by hand, with sessions on known days. */
const BACKUP = {
  format: "open-pomodoro-backup",
  schemaVersion: 1,
  exportedAt: "2026-03-11T12:00:00.000Z",
  settings: { dailyGoal: 2 },
  tags: [{ id: "w", name: "writing", color: null, archived: false }],
  sessions: [
    session("a", "2026-03-09T09:00:00.000Z", "2026-03-09T09:25:00.000Z", "w"),
    session("b", "2026-03-09T10:00:00.000Z", "2026-03-09T10:25:00.000Z", "w"),
    session("c", "2026-03-10T09:00:00.000Z", "2026-03-10T09:25:00.000Z"),
  ],
};

describe("pomo export and import", () => {
  const dataDir = useDataDirs();

  it("imports a backup that stats then report", async () => {
    const dir = dataDir();
    const file = join(dir, "backup.json");
    writeFileSync(file, JSON.stringify(BACKUP));

    const imported = await runPomo(["import", file], { dataDir: dir });
    expect(imported.code).toBe(0);
    expect(imported.stdout).toContain("  sessions: 3 added, 0 updated\n");

    // --replace also takes the backup's settings (dailyGoal 2).
    await runPomo(["import", file, "--replace", "--yes"], { dataDir: dir });
    const stats = await runPomo(["stats", "--from", "2026-03-09", "--to", "2026-03-10", "--json"], {
      dataDir: dir,
      env: { TZ: "UTC" },
    });
    expect(JSON.parse(stats.stdout)).toMatchObject({
      summary: { completedFocus: 3, daysGoalMet: 1, bestDay: "2026-03-09" },
      tags: [
        { tag: "writing", completedFocus: 2 },
        { tag: null, completedFocus: 1 },
      ],
    });
  });

  it("moves data from one machine to another", async () => {
    const [home, work] = [dataDir(), dataDir()];
    await runPomo(["start", "--tag", "reading"], { dataDir: home });
    await runPomo(["abandon"], { dataDir: home });

    const file = join(home, "out.json");
    expect((await runPomo(["export", file], { dataDir: home })).stdout).toBe(
      `Exported 1 session, 1 tag and settings to ${file}\n`,
    );
    await runPomo(["import", file, "--replace", "--yes"], { dataDir: work });

    const fromWork = await runPomo(["export"], { dataDir: work });
    const original = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const copy = JSON.parse(fromWork.stdout) as Record<string, unknown>;
    expect({ ...copy, exportedAt: null }).toEqual({ ...original, exportedAt: null });
  });

  it("exports CSV to stdout", async () => {
    const dir = dataDir();
    const file = join(dir, "backup.json");
    writeFileSync(file, JSON.stringify(BACKUP));
    await runPomo(["import", file], { dataDir: dir });

    const csv = await runPomo(["export", "--csv"], { dataDir: dir });
    expect(csv.stdout.trimEnd().split("\r\n")).toHaveLength(4);
    expect(csv.stdout).toMatch(/^id,day,kind,status,started_at/);
  });

  it("asks for --yes before --replace when not run in a terminal", async () => {
    const dir = dataDir();
    const file = join(dir, "backup.json");
    writeFileSync(file, JSON.stringify(BACKUP));
    const result = await runPomo(["import", file, "--replace"], { dataDir: dir });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Add --yes to confirm.");
  });

  it("rejects a file that isn't a backup and changes nothing", async () => {
    const dir = dataDir();
    const file = join(dir, "bad.json");
    writeFileSync(file, "not json");
    expect(await runPomo(["import", file], { dataDir: dir })).toEqual({
      code: 1,
      stdout: "",
      stderr: "pomo: The file is not valid JSON\n",
    });
  });
});
