import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as {
  version: string;
};

describe("pomo binary", () => {
  const dataDir = useDataDirs();

  it("prints the package version with --version", async () => {
    const result = await runPomo(["--version"]);
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(version);
  });

  it("describes itself with --help", async () => {
    const result = await runPomo(["--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Usage: pomo");
    expect(result.stdout).toContain("A Pomodoro timer and logger for your terminal.");
  });

  it("rejects unknown arguments with a non-zero exit code", async () => {
    const result = await runPomo(["definitely-not-a-command"]);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("error");
  });

  it("explains that the TUI needs a terminal when there isn't one", async () => {
    const result = await runPomo([], { dataDir: dataDir() });
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("The timer needs a terminal");
  });
});
