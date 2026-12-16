import type { Session } from "@open-pomodoro/core";
import { createStore, openDatabase } from "@open-pomodoro/storage";
import { afterEach } from "vitest";
import type { Context } from "./context.js";
import { type ProgramIO, runCli } from "./program.js";

export const MINUTE = 60_000;

/** 2026-03-10 09:00 local time (Europe/Warsaw in tests). */
export const T0 = new Date(2026, 2, 10, 9, 0).getTime();

export interface TestContext extends Context {
  /** Everything printed, one entry per print call. */
  output: string[];
  /** Moves the clock forward. */
  advance(ms: number): void;
  /** Answers for confirm(), in order. */
  answers: boolean[];
  questions: string[];
}

/** A context over an in-memory database with a fake clock and ids s1, s2, ... */
export function useTestContext(): (options?: {
  now?: number;
  interactive?: boolean;
}) => TestContext {
  const open: TestContext[] = [];
  afterEach(() => {
    for (const ctx of open.splice(0)) {
      try {
        ctx.store.close();
      } catch {
        // Already closed by the command.
      }
    }
  });
  return ({ now = T0, interactive = false } = {}) => {
    let clock = now;
    let ids = 0;
    const ctx: TestContext = {
      store: createStore(openDatabase(":memory:")),
      now: () => clock,
      newId: () => `s${++ids}`,
      output: [],
      print: (text) => ctx.output.push(text),
      interactive,
      answers: [],
      questions: [],
      confirm: async (question) => {
        ctx.questions.push(question);
        return ctx.answers.shift() ?? false;
      },
      advance: (ms) => {
        clock += ms;
      },
    };
    open.push(ctx);
    return ctx;
  };
}

/** Runs pomo in-process against a test context; the store stays open for assertions. */
export async function run(ctx: TestContext, ...argv: string[]) {
  let out = "";
  let err = "";
  const close = ctx.store.close;
  ctx.store.close = () => {};
  const io: ProgramIO = {
    version: "0.0.0-test",
    context: () => ctx,
    tui: () => {},
    writeOut: (text) => (out += text),
    writeErr: (text) => (err += text),
  };
  const before = ctx.output.length;
  try {
    const code = await runCli(argv, io);
    return {
      code,
      out:
        out +
        ctx.output
          .slice(before)
          .map((l) => `${l}\n`)
          .join(""),
      err,
    };
  } finally {
    ctx.store.close = close;
  }
}

/** A finished session for seeding history. */
export function finished(id: string, startedAt: number, overrides: Partial<Session> = {}): Session {
  const plannedMs = overrides.plannedMs ?? 25 * MINUTE;
  return {
    id,
    kind: "focus",
    status: "completed",
    plannedMs,
    startedAt,
    endedAt: startedAt + plannedMs,
    pausedAt: null,
    pausedTotalMs: 0,
    tagId: null,
    note: null,
    interruptionsInternal: 0,
    interruptionsExternal: 0,
    ...overrides,
  };
}
