import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Settings } from "@open-pomodoro/core";
import { notify } from "node-notifier";

/** Works both from src/ and from the bundle in dist/, which are siblings of assets/. */
export const CHIME = fileURLToPath(new URL("../assets/chime.wav", import.meta.url));

export interface AlertDeps {
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  /** Shows a desktop notification, if the system can. */
  notify(title: string, message: string): void;
  /** Runs a program; resolves to whether it exists and succeeded. */
  run(command: string, args: string[]): Promise<boolean>;
  /** Rings the terminal bell. */
  bell(): void;
}

export type Alert = (title: string, message: string, settings: Settings) => Promise<void>;

/** Commands that can play a WAV file, in order of preference. */
export function playersFor(platform: NodeJS.Platform, file: string): [string, string[]][] {
  switch (platform) {
    case "darwin":
      return [["afplay", [file]]];
    case "win32": {
      const quoted = `'${file.replaceAll("'", "''")}'`;
      const script = `(New-Object Media.SoundPlayer ${quoted}).PlaySync()`;
      return [["powershell", ["-NoProfile", "-NonInteractive", "-Command", script]]];
    }
    default:
      return [
        ["pw-play", [file]],
        ["paplay", [file]],
        ["aplay", ["-q", file]],
      ];
  }
}

/**
 * Tells the user that a session ended, with a notification and a chime as set
 * in the settings. The terminal bell replaces the chime when nothing can play
 * it, and over SSH, where a sound would come out of the wrong computer.
 */
export function createAlert(deps: AlertDeps): Alert {
  const remote = Boolean(deps.env.SSH_CONNECTION ?? deps.env.SSH_TTY);

  async function playChime(): Promise<boolean> {
    if (remote) return false;
    for (const [command, args] of playersFor(deps.platform, CHIME)) {
      if (await deps.run(command, args)) return true;
    }
    return false;
  }

  return async (title, message, settings) => {
    if (settings.notifications && !remote) deps.notify(title, message);
    if (settings.sound && !(await playChime())) deps.bell();
  };
}

const PLAYER_TIMEOUT = 10_000;

export function runProgram(command: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: "ignore",
      timeout: PLAYER_TIMEOUT,
      windowsHide: true,
    });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

/* v8 ignore start -- the real desktop and terminal; checked by hand */
export function createSystemAlert(): Alert {
  return createAlert({
    platform: process.platform,
    env: process.env,
    notify: (title, message) => {
      // A missing notification service is fine: the TUI shows the same message.
      notify({ title, message }, () => {});
    },
    run: runProgram,
    bell: () => process.stdout.write("\x07"),
  });
}
/* v8 ignore stop */
