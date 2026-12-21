import { spawn } from "node:child_process";
import { stripVTControlCharacters } from "node:util";
import { BIN } from "./run-pomo.js";

/** `script` gives a program a real terminal without a native addon; Windows has no such tool. */
export const canRunTui = process.platform !== "win32";

const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/** Runs the TUI of the built binary in an 80x24 pseudo-terminal. */
export function runTui(dataDir: string) {
  const command = `stty cols 80 rows 24; exec ${quote(process.execPath)} ${quote(BIN)}`;
  const args =
    process.platform === "linux"
      ? ["-qec", command, "/dev/null"]
      : ["-q", "/dev/null", "sh", "-c", command];
  const child = spawn("script", args, {
    // With SSH_TTY set, alerts ring the bell instead of reaching the developer's desktop.
    env: { ...process.env, POMO_DATA_DIR: dataDir, SSH_TTY: "/dev/pts/0", TERM: "xterm-256color" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let raw = "";
  let stderr = "";
  let exitCode: number | null | undefined;
  let seen = 0;
  const watchers = new Set<() => void>();
  const changed = () => watchers.forEach((watcher) => watcher());
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    raw += chunk;
    changed();
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  const exited = new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      exitCode = code;
      resolve(code);
    });
  });
  /** What the terminal showed, plus what explains an empty screen. */
  const describe = () =>
    [
      stripVTControlCharacters(raw.slice(seen)),
      `--- raw output (last 300 chars): ${JSON.stringify(raw.slice(-300))}`,
      `--- stderr: ${JSON.stringify(stderr)}`,
      `--- ${exitCode === undefined ? "still running" : `exited with ${exitCode}`}`,
    ].join("\n");

  return {
    raw: () => raw,
    /** Waits for text drawn since the last key press. */
    see(text: string): Promise<void> {
      return new Promise((resolve, reject) => {
        const done = () => {
          clearTimeout(timeout);
          watchers.delete(check);
        };
        const check = () => {
          if (!stripVTControlCharacters(raw.slice(seen)).includes(text)) return;
          done();
          resolve();
        };
        const timeout = setTimeout(() => {
          done();
          reject(new Error(`Never saw "${text}" in:\n${describe()}`));
        }, 10_000);
        watchers.add(check);
        check();
      });
    },
    press(key: string): void {
      seen = raw.length;
      child.stdin.write(key);
    },
    exited,
    kill: () => child.kill(),
  };
}
