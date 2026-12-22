import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";

/** Makes the pomo process believe it runs on Node `version`. CI also tries a real old Node. */
const pretendNode = (version: string): NodeJS.ProcessEnv => {
  const script = `Object.defineProperty(process, "versions", { value: { ...process.versions, node: "${version}" } });`;
  return { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(script)}` };
};

describe("pomo on an old Node", () => {
  const dataDir = useDataDirs();

  it("says which versions work instead of crashing, and doesn't touch the data", async () => {
    const dir = dataDir();
    const result = await runPomo(["status"], { dataDir: dir, env: pretendNode("20.19.0") });
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/^pomo: needs Node\.js 22\.22\.2\+.*20\.19\.0.*\n$/);
    expect(existsSync(join(dir, "pomo.sqlite"))).toBe(false);
  });

  it("runs on a supported one", async () => {
    const result = await runPomo(["status"], { dataDir: dataDir(), env: pretendNode("24.15.0") });
    expect(result).toMatchObject({ code: 0, stderr: "" });
  });
});
