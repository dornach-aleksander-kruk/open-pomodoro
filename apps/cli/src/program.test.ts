import { SessionError } from "@open-pomodoro/core";
import { describe, expect, it, vi } from "vitest";
import { CliError } from "./errors.js";
import { type ProgramIO, runCli } from "./program.js";
import { run, useTestContext } from "./test-helpers.js";

function io(overrides: Partial<ProgramIO> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      version: "1.2.3",
      context: () => {
        throw new Error("context should not be opened");
      },
      tui: vi.fn(),
      writeOut: (t: string) => out.push(t),
      writeErr: (t: string) => err.push(t),
      ...overrides,
    } satisfies ProgramIO,
  };
}

describe("runCli", () => {
  const testContext = useTestContext();

  it("prints the version without opening the database", async () => {
    const { io: cli, out } = io();
    expect(await runCli(["--version"], cli)).toBe(0);
    expect(out.join("")).toBe("1.2.3\n");
  });

  it("prints help without opening the database", async () => {
    const { io: cli, out } = io();
    expect(await runCli(["--help"], cli)).toBe(0);
    expect(out.join("")).toContain("Usage: pomo");
  });

  it("opens the TUI with no command", async () => {
    const ctx = testContext();
    const { io: cli } = io({ context: () => ctx });
    expect(await runCli([], cli)).toBe(0);
    expect(cli.tui).toHaveBeenCalledExactlyOnceWith(ctx);
  });

  it("fails on an unknown command", async () => {
    const { io: cli, err } = io();
    expect(await runCli(["nope"], cli)).toBe(1);
    expect(err.join("")).toContain("error: too many arguments");
  });

  it.each([new CliError("bad input"), new SessionError("bad input")])(
    "prints a user error without a stack trace: %s",
    async (error) => {
      const { io: cli, err } = io({
        context: () => {
          throw error;
        },
      });
      expect(await runCli(["status"], cli)).toBe(1);
      expect(err.join("")).toBe("pomo: bad input\n");
    },
  );

  it("lets bugs through", async () => {
    const { io: cli } = io({
      context: () => {
        throw new TypeError("bug");
      },
    });
    await expect(runCli(["status"], cli)).rejects.toThrow("bug");
  });

  it("closes the database after a command", async () => {
    const ctx = testContext();
    const close = vi.spyOn(ctx.store, "close");
    const { io: cli } = io({ context: () => ctx });
    await runCli(["status"], cli);
    expect(close).toHaveBeenCalledOnce();
  });

  it("runs commands through the test helper", async () => {
    expect((await run(testContext(), "status")).code).toBe(0);
  });
});
