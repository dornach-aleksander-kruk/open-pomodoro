import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { BIN, runPomo } from "./run-pomo.js";

const NEXT = "20990101000000_next";

describe("updating pomo and going back", () => {
  const dataDir = useDataDirs();
  let nextDist: string;
  let nextBin: string;

  // The built binary with one more migration, as a future version would have.
  // It has to sit next to dist to find package.json and node_modules.
  beforeAll(() => {
    const dist = dirname(BIN);
    nextDist = mkdtempSync(join(dist, "..", "dist-next-"));
    cpSync(dist, nextDist, { recursive: true });
    const migration = join(nextDist, "migrations", NEXT);
    mkdirSync(migration);
    writeFileSync(join(migration, "migration.sql"), "ALTER TABLE tags ADD COLUMN emoji text;");
    nextBin = join(nextDist, "main.mjs");
  });
  afterAll(() => rmSync(nextDist, { recursive: true, force: true }));

  it("backs up the data on update, and the old version refuses the new data", async () => {
    const dir = dataDir();
    const backup = join(dir, `pomo-before-${NEXT}.sqlite`);
    expect(await runPomo(["start", "--tag", "writing"], { dataDir: dir })).toMatchObject({
      code: 0,
    });
    expect(existsSync(backup)).toBe(false);

    const updated = await runPomo(["status", "--json"], { dataDir: dir, bin: nextBin });
    expect(updated).toMatchObject({ code: 0, stderr: "" });
    expect(JSON.parse(updated.stdout)).toMatchObject({ state: "running", tag: "writing" });
    expect(existsSync(backup)).toBe(true);

    const old = await runPomo(["abandon"], { dataDir: dir });
    expect(old).toMatchObject({ code: 1, stdout: "" });
    expect(old.stderr).toMatch(/^pomo: your data was last used by a newer version of pomo.*\n$/);

    // The refused command changed nothing.
    const after = await runPomo(["status", "--json"], { dataDir: dir, bin: nextBin });
    expect(JSON.parse(after.stdout)).toMatchObject({ state: "running", tag: "writing" });

    // Putting the backup in place of the database is how to go back.
    const restored = dataDir();
    cpSync(backup, join(restored, "pomo.sqlite"));
    const back = await runPomo(["status", "--json"], { dataDir: restored });
    expect(back).toMatchObject({ code: 0, stderr: "" });
    expect(JSON.parse(back.stdout)).toMatchObject({ state: "running", tag: "writing" });
  });
});
