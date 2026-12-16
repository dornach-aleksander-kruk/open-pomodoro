import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createDataDir, runPomo } from "./run-pomo.js";

describe("pomo status", () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => cleanups.splice(0).forEach((fn) => fn()));
  const dataDir = () => {
    const dir = createDataDir();
    cleanups.push(dir.cleanup);
    return dir.path;
  };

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
