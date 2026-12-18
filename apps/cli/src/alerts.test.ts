import { existsSync } from "node:fs";
import { DEFAULT_SETTINGS } from "@open-pomodoro/core";
import { describe, expect, it, vi } from "vitest";
import { type AlertDeps, CHIME, createAlert, playersFor, runProgram } from "./alerts.js";

function deps(overrides: Partial<AlertDeps> = {}) {
  return {
    platform: "linux" as const,
    env: {},
    notify: vi.fn(),
    run: vi.fn(async (_command: string, _args: string[]) => true),
    bell: vi.fn(),
    ...overrides,
  };
}

describe("createAlert", () => {
  it("shows a notification and plays the chime", async () => {
    const d = deps();
    await createAlert(d)("Focus done", "1/16 today", DEFAULT_SETTINGS);
    expect(d.notify).toHaveBeenCalledExactlyOnceWith("Focus done", "1/16 today");
    expect(d.run).toHaveBeenCalledExactlyOnceWith("pw-play", [CHIME]);
    expect(d.bell).not.toHaveBeenCalled();
  });

  it("tries the next player when one is missing", async () => {
    const run = vi.fn(async (command: string) => command === "aplay");
    const d = deps({ run });
    await createAlert(d)("t", "m", DEFAULT_SETTINGS);
    expect(run.mock.calls.map(([command]) => command)).toEqual(["pw-play", "paplay", "aplay"]);
    expect(d.bell).not.toHaveBeenCalled();
  });

  it("rings the bell when nothing can play the chime", async () => {
    const d = deps({ run: vi.fn(async () => false) });
    await createAlert(d)("t", "m", DEFAULT_SETTINGS);
    expect(d.bell).toHaveBeenCalledOnce();
  });

  it.each([{ SSH_CONNECTION: "1.2.3.4 5 6.7.8.9 22" }, { SSH_TTY: "/dev/pts/1" }])(
    "only rings the bell over SSH: %o",
    async (env) => {
      const d = deps({ env });
      await createAlert(d)("t", "m", DEFAULT_SETTINGS);
      expect(d.bell).toHaveBeenCalledOnce();
      expect(d.notify).not.toHaveBeenCalled();
      expect(d.run).not.toHaveBeenCalled();
    },
  );

  it("respects the settings", async () => {
    const d = deps();
    const alert = createAlert(d);
    await alert("t", "m", { ...DEFAULT_SETTINGS, sound: false });
    expect(d.notify).toHaveBeenCalledOnce();
    expect(d.run).not.toHaveBeenCalled();
    await alert("t", "m", { ...DEFAULT_SETTINGS, notifications: false });
    expect(d.notify).toHaveBeenCalledOnce();
    expect(d.run).toHaveBeenCalledOnce();
    expect(d.bell).not.toHaveBeenCalled();
  });
});

describe("playersFor", () => {
  it("uses afplay on macOS", () => {
    expect(playersFor("darwin", "/a.wav")).toEqual([["afplay", ["/a.wav"]]]);
  });

  it("quotes the path for PowerShell on Windows", () => {
    const [player] = playersFor("win32", "C:\\it's\\a.wav");
    expect(player?.[0]).toBe("powershell");
    expect(player?.[1].at(-1)).toBe("(New-Object Media.SoundPlayer 'C:\\it''s\\a.wav').PlaySync()");
  });
});

describe("runProgram", () => {
  it("resolves to whether the program succeeded", async () => {
    expect(await runProgram(process.execPath, ["-e", ""])).toBe(true);
    expect(await runProgram(process.execPath, ["-e", "process.exit(1)"])).toBe(false);
    expect(await runProgram("definitely-not-a-program", [])).toBe(false);
  });
});

it("ships the chime", () => {
  expect(existsSync(CHIME)).toBe(true);
});
