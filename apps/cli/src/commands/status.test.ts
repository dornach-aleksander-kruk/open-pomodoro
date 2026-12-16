import { DEFAULT_SETTINGS, pauseSession, startSession } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { finished, MINUTE, run, T0, useTestContext } from "../test-helpers.js";

describe("pomo status", () => {
  const testContext = useTestContext();

  const startFocus = (ctx: ReturnType<typeof testContext>, at = T0) =>
    ctx.store.sessions.insert(
      startSession({ id: "run", kind: "focus", now: at, settings: DEFAULT_SETTINGS }),
    );

  it("shows idle with today's progress and what comes next", async () => {
    const ctx = testContext();
    ctx.store.sessions.insert(finished("a", T0 - 60 * MINUTE));
    const result = await run(ctx, "status");
    expect(result).toEqual({
      code: 0,
      out: "Idle · next: short break\nToday: 1/16\n",
      err: "",
    });
  });

  it("shows the running session with time left and its tag", async () => {
    const ctx = testContext();
    ctx.store.tags.insert({ id: "t1", name: "writing", color: null, archived: false });
    ctx.store.sessions.insert({
      ...startSession({ id: "run", kind: "focus", now: T0, settings: DEFAULT_SETTINGS }),
      tagId: "t1",
    });
    ctx.advance(10 * MINUTE + 30_000);
    expect((await run(ctx, "status")).out).toBe("Focus · 14:30 left · writing\nToday: 0/16\n");
  });

  it("shows a paused session", async () => {
    const ctx = testContext();
    ctx.store.sessions.insert(
      pauseSession(
        startSession({ id: "run", kind: "short_break", now: T0, settings: DEFAULT_SETTINGS }),
        T0 + MINUTE,
      ),
    );
    ctx.advance(30 * MINUTE);
    expect((await run(ctx, "status")).out).toBe("Short break · paused · 4:00 left\nToday: 0/16\n");
  });

  it("completes and saves a session whose time ran out while pomo was closed", async () => {
    const ctx = testContext();
    startFocus(ctx);
    ctx.advance(3 * 60 * MINUTE);

    expect((await run(ctx, "status")).out).toBe("Idle · next: short break\nToday: 1/16\n");
    expect(ctx.store.sessions.findById("run")).toMatchObject({
      status: "completed",
      endedAt: T0 + 25 * MINUTE,
    });
  });

  it("prints JSON for scripts", async () => {
    const ctx = testContext();
    startFocus(ctx);
    ctx.advance(5 * MINUTE);
    const json: unknown = JSON.parse((await run(ctx, "status", "--json")).out);
    expect(json).toEqual({
      state: "running",
      kind: "focus",
      remaining: "20:00",
      remainingMs: 20 * MINUTE,
      elapsedMs: 5 * MINUTE,
      plannedMs: 25 * MINUTE,
      startedAt: new Date(T0).toISOString(),
      endsAt: new Date(T0 + 25 * MINUTE).toISOString(),
      tag: null,
      note: null,
      today: { day: "2026-03-10", completedFocus: 0, goal: 16 },
      next: { kind: "focus", untilLongBreak: 4 },
    });
  });

  it("prints JSON when idle, with nulls for the session", async () => {
    const ctx = testContext();
    const json = JSON.parse((await run(ctx, "status", "--json")).out) as Record<string, unknown>;
    expect(json).toMatchObject({ state: "idle", kind: null, remaining: null, endsAt: null });
  });

  it("has no end time while paused, and a missing tag shows as none", async () => {
    const ctx = testContext();
    ctx.store.tags.insert({ id: "t1", name: "x", color: null, archived: false });
    ctx.store.sessions.insert(
      pauseSession(
        {
          ...startSession({ id: "run", kind: "focus", now: T0, settings: DEFAULT_SETTINGS }),
          tagId: "t1",
        },
        T0 + MINUTE,
      ),
    );
    ctx.store.tags.delete("t1");
    const json = JSON.parse((await run(ctx, "status", "--json")).out) as Record<string, unknown>;
    expect(json).toMatchObject({ state: "paused", endsAt: null, tag: null });
  });

  it("counts the day from dayStartsAt", async () => {
    // 02:00 belongs to the previous day with the default 04:00 start.
    const ctx = testContext({ now: new Date(2026, 2, 11, 2, 0).getTime() });
    ctx.store.sessions.insert(finished("late", new Date(2026, 2, 10, 23, 0).getTime()));
    const json = JSON.parse((await run(ctx, "status", "--json")).out) as {
      today: { day: string; completedFocus: number };
    };
    expect(json.today).toEqual({ day: "2026-03-10", completedFocus: 1, goal: 16 });
  });
});
