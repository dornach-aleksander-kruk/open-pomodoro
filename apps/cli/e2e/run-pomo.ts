import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const BIN = join(dirname(fileURLToPath(import.meta.url)), "../dist/main.mjs");

export interface PomoResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** A throwaway data directory, so e2e tests never touch real user data. */
export function createDataDir(): { path: string; cleanup: () => void } {
  const path = mkdtempSync(join(tmpdir(), "pomo-e2e-"));
  return { path, cleanup: () => rmSync(path, { recursive: true, force: true }) };
}

/**
 * Runs the built `pomo` binary as a separate process, or another copy of it
 * given as `bin`, such as one installed from the npm package.
 */
export function runPomo(
  args: string[],
  options: {
    dataDir?: string;
    input?: string;
    env?: NodeJS.ProcessEnv;
    bin?: string;
    cwd?: string;
  } = {},
): Promise<PomoResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [options.bin ?? BIN, ...args], {
      cwd: options.cwd,
      env: {
        ...process.env,
        ...options.env,
        ...(options.dataDir ? { POMO_DATA_DIR: options.dataDir } : {}),
        NO_COLOR: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(options.input ?? "");
  });
}
