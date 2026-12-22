import { DEFAULT_SETTINGS, startSession } from "@open-pomodoro/core";
import { openStore } from "@open-pomodoro/storage";
import { afterEach, describe, expect, it } from "vitest";
import { useDataDirs } from "./helpers.js";
import { runPomo } from "./run-pomo.js";
import { canRunTui, runTui } from "./run-tui.js";

const MINUTE = 60_000;

describe.skipIf(!canRunTui)("the TUI in a real terminal", () => {
  const dataDir = useDataDirs();
  const running: ReturnType<typeof runTui>[] = [];
  afterEach(() => {
    for (const tui of running.splice(0)) tui.kill();
  });

  const open = (dir: string, env: NodeJS.ProcessEnv = {}) => {
    const tui = runTui(dir, undefined, env);
    running.push(tui);
    return tui;
  };
  const status = async (dir: string) =>
    JSON.parse((await runPomo(["status", "--json"], { dataDir: dir })).stdout) as {
      state: string;
      kind: string | null;
      tag: string | null;
      note: string | null;
      today: { completedFocus: number };
    };
  /** Puts a focus session in the database as if it had started `ago` ms ago. */
  const startedAgo = (dir: string, ago: number) => {
    const store = openStore({ dataDir: dir });
    store.sessions.insert(
      startSession({
        id: "seeded",
        kind: "focus",
        now: Date.now() - ago,
        settings: DEFAULT_SETTINGS,
      }),
    );
    store.close();
  };

  it("runs a session that other commands can see and change, and leaves it running on quit", async () => {
    const dir = dataDir();
    const tui = open(dir);
    await tui.see("space start");
    tui.press(" ");
    await tui.see("space pause");
    expect(await status(dir)).toMatchObject({ state: "running", kind: "focus" });

    await runPomo(["pause"], { dataDir: dir });
    await tui.see("Focus · paused");
    await runPomo(["resume"], { dataDir: dir });

    tui.press("q");
    expect(await tui.exited).toBe(0);
    // Back on the normal screen, with a reminder that the session goes on.
    expect(tui.raw()).toContain("\x1b[?1049l");
    await tui.see("left");
    expect((await status(dir)).state).toBe("running");
  });

  it("picks up a running session when reopened", async () => {
    const dir = dataDir();
    await runPomo(["start", "--tag", "writing"], { dataDir: dir });
    const tui = open(dir);
    await tui.see("space pause");
    await tui.see("Tag writing");
    // Ctrl+C is an ordinary key only once the TUI reads keys; before that it's a signal.
    tui.press("?");
    await tui.see("any key closes this help");
    tui.press("\x03");
    expect(await tui.exited).toBe(0);
  });

  it("saves a tag, a note and interruptions", async () => {
    const dir = dataDir();
    const tui = open(dir);
    await tui.see("space start");
    tui.press(" ");
    await tui.see("space pause");
    tui.press("t");
    await tui.see("Tag for this session");
    tui.press("deep work");
    await tui.see('Create "deep work"');
    tui.press("\r");
    await tui.see("Tag deep work");
    tui.press("n");
    await tui.see("Note for the focus session");
    tui.press("chapter 2");
    await tui.see("chapter 2");
    tui.press("\r");
    await tui.see("Note saved");
    tui.press("i");
    await tui.see("1 internal, 0 external");
    expect(await status(dir)).toMatchObject({ tag: "deep work", note: "chapter 2" });

    tui.press("x");
    await tui.see("Abandon this focus session?");
    tui.press("y");
    await tui.see("Focus abandoned");
    tui.press("q");
    expect(await tui.exited).toBe(0);
    const backup = JSON.parse((await runPomo(["export"], { dataDir: dir })).stdout) as {
      sessions: object[];
    };
    expect(backup.sessions).toEqual([
      expect.objectContaining({ status: "abandoned", interruptionsInternal: 1 }),
    ]);
  });

  it("rings when a session runs out and starts the break if set to", async () => {
    const dir = dataDir();
    await runPomo(["config", "set", "autoStartBreaks", "on"], { dataDir: dir });
    startedAgo(dir, 25 * MINUTE - 3000);
    const tui = open(dir);
    await tui.see("x abandon");
    expect(tui.raw()).not.toContain("\x07");
    await tui.see("Focus done. Time for a short break.");
    await tui.see("Today 1/16");
    expect(tui.raw()).toContain("\x07");
    expect(await status(dir)).toMatchObject({ kind: "short_break", today: { completedFocus: 1 } });
  });

  it("completes a session that ran out while it was closed", async () => {
    const dir = dataDir();
    startedAgo(dir, 27 * MINUTE);
    const tui = open(dir);
    await tui.see("while you were away");
    expect(tui.raw()).not.toContain("\x07");
    expect(await status(dir)).toMatchObject({ state: "idle", today: { completedFocus: 1 } });
  });

  it("adds and deletes a past session, seen by pomo stats and the stats view", async () => {
    const dir = dataDir();
    // Midnight as the start of the day keeps yesterday's 10:00 in the past at any hour.
    await runPomo(["config", "set", "dayStartsAt", "00:00"], { dataDir: dir });
    const completed = async () => {
      const { stdout } = await runPomo(["stats", "--from", "2020-01-01", "--json"], {
        dataDir: dir,
      });
      return (JSON.parse(stdout) as { summary: { completedFocus: number } }).summary.completedFocus;
    };
    const tui = open(dir);
    await tui.see("space start");
    tui.press("3");
    await tui.see("(today)");
    tui.press("\x1b[D");
    await tui.see("No sessions on this day");
    tui.press("a");
    await tui.see("Add a completed focus session");
    for (const [text, next] of [
      ["10:00", "› Minutes"],
      ["", "› Tag"],
      ["deep work", "› Note"],
    ] as const) {
      if (text) {
        tui.press(text);
        await tui.see(text);
      }
      tui.press("\r");
      await tui.see(next);
    }
    tui.press("\r");
    await tui.see("Focus session from 10:00 added");
    expect(await completed()).toBe(1);

    tui.press("2");
    await tui.see("Streak");
    tui.press("3");
    await tui.see("(today)");
    tui.press("\x1b[D");
    await tui.see("deep work");
    tui.press("d");
    await tui.see("Delete the focus from 10:00?");
    tui.press("y");
    await tui.see("Session deleted");
    expect(await completed()).toBe(0);
  });

  it("changes settings that other commands use", async () => {
    const dir = dataDir();
    const tui = open(dir);
    await tui.see("space start");
    tui.press("4");
    await tui.see("Daily goal");
    tui.press("\x1b[C");
    await tui.see("26 (default 25)");
    expect((await runPomo(["config", "get", "focusMinutes"], { dataDir: dir })).stdout).toContain(
      "26",
    );
    expect((await runPomo(["start"], { dataDir: dir })).stdout).toContain("26:00");
  });

  /** Escape codes that set a foreground or background color. */
  // eslint-disable-next-line no-control-regex
  const COLOR = /\x1b\[(?:3[0-8]|4[0-8]|9[0-7]|10[0-7])[;m]/;

  it("shows no colors with NO_COLOR, but keeps the cursor and the active tab visible", async () => {
    const dir = dataDir();
    await runPomo(["start", "--tag", "writing"], { dataDir: dir });
    const tui = open(dir, { NO_COLOR: "1" });
    await tui.see("›1 Timer");
    await tui.see("space pause");
    for (const [key, text] of [
      ["2", "›2 Stats"],
      ["3", "›3 History"],
      ["4", "›4 Settings"],
      ["1", "›1 Timer"],
      ["n", "Note for the focus session"],
      ["\r", "Note"],
      ["x", "Abandon this focus session?"],
      ["y", "Focus abandoned"],
    ] as const) {
      tui.press(key);
      await tui.see(text);
    }
    tui.press("q");
    expect(await tui.exited).toBe(0);
    expect(tui.raw()).not.toMatch(COLOR);
    expect(tui.raw()).toContain("\x1b[7m");
  });

  it("uses colors without NO_COLOR", async () => {
    const tui = open(dataDir(), { NO_COLOR: "" });
    await tui.see("space start");
    expect(tui.raw()).toMatch(COLOR);
  });
});
