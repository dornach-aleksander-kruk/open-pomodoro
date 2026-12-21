import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, inject, it } from "vitest";
import { useDataDirs } from "../e2e/helpers.js";
import { createDataDir, runPomo } from "../e2e/run-pomo.js";
import { canRunTui, runTui } from "../e2e/run-tui.js";

const installDir = inject("installDir");
const packageDir = join(installDir, "node_modules", "open-pomodoro");
const bin = join(packageDir, "dist", "main.mjs");
const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

/** Every file in `dir`, as paths relative to it with forward slashes. */
const listFiles = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();

describe("the package installed from npm's tarball", () => {
  const dataDir = useDataDirs();

  it("ships the binary, its migrations, the chime, the README and the license", () => {
    const files = listFiles(packageDir);
    expect(files).toEqual(
      expect.arrayContaining([
        "LICENSE",
        "README.md",
        "package.json",
        "assets/chime.wav",
        "dist/main.mjs",
      ]),
    );
    expect(files.some((file) => /^dist\/migrations\/.+\/migration\.sql$/.test(file))).toBe(true);
  });

  it("leaves out sources, tests and build leftovers", () => {
    const stray = listFiles(packageDir).filter(
      (file) =>
        /\.(ts|tsx)$/.test(file) || /^(src|e2e|e2e-package|coverage|node_modules)\//.test(file),
    );
    expect(stray).toEqual([]);
  });

  it("puts a working pomo command on the path", async () => {
    const shim = join(installDir, "node_modules", ".bin", "pomo");
    const { stdout } =
      process.platform === "win32"
        ? await promisify(execFile)(`"${shim}.cmd"`, ["--version"], { shell: true })
        : await promisify(execFile)(shim, ["--version"]);
    expect(stdout.trim()).toBe(version);
  });

  it("runs a session with its own dependencies, without warnings", async () => {
    const dir = dataDir();
    const started = await runPomo(["start", "--tag", "writing"], { bin, dataDir: dir });
    expect(started).toMatchObject({ code: 0, stderr: "" });

    const status = await runPomo(["status", "--json"], { bin, dataDir: dir });
    expect(status).toMatchObject({ code: 0, stderr: "" });
    expect(JSON.parse(status.stdout)).toMatchObject({
      state: "running",
      kind: "focus",
      tag: "writing",
    });
    expect(existsSync(join(dir, "pomo.sqlite"))).toBe(true);
  });

  it("exports to and imports from paths relative to the working directory", async () => {
    const dir = dataDir();
    const work = createDataDir();
    try {
      await runPomo(["start"], { bin, dataDir: dir });
      const exported = await runPomo(["export", "backup.json"], {
        bin,
        dataDir: dir,
        cwd: work.path,
      });
      expect(exported.code).toBe(0);
      expect(existsSync(join(work.path, "backup.json"))).toBe(true);

      const imported = await runPomo(["import", "backup.json"], {
        bin,
        dataDir: dataDir(),
        cwd: work.path,
      });
      expect(imported).toMatchObject({ code: 0, stderr: "" });
    } finally {
      work.cleanup();
    }
  });

  describe.skipIf(!canRunTui)("in a real terminal", () => {
    const running: ReturnType<typeof runTui>[] = [];
    afterEach(() => {
      for (const tui of running.splice(0)) tui.kill();
    });

    it("opens the TUI and quits", async () => {
      const tui = runTui(dataDir(), bin);
      running.push(tui);
      await tui.see("space start");
      tui.press("q");
      expect(await tui.exited).toBe(0);
    });
  });
});
