import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";

describe("pomo status", () => {
  const dataDir = useDataDirs();

  it("creates the database on first run, using the migrations shipped in dist", async () => {
    const dir = join(dataDir(), "fresh");
    const result = await runPomo(["status"], { dataDir: dir });

    expect(result).toEqual({ code: 0, stdout: "Idle · next: focus\nToday: 0/16\n", stderr: "" });
    expect(existsSync(join(dir, "pomo.sqlite"))).toBe(true);
  });

  it("prints JSON", async () => {
    const result = await runPomo(["status", "--json"], { dataDir: dataDir() });
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ state: "idle", next: { kind: "focus" } });
  });

  it("doesn't create a database for --help", async () => {
    const dir = dataDir();
    await runPomo(["--help"], { dataDir: dir });
    expect(existsSync(join(dir, "pomo.sqlite"))).toBe(false);
  });
});
