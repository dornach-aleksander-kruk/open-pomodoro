import { DEFAULT_SETTINGS, startSession } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { addPastSession, deleteSession, sessionsOn, timeOnDay } from "./history.js";
import { finished, MINUTE, T0, useTestContext } from "./test-helpers.js";
import { startTimer } from "./timer.js";

const DAY = "2026-03-10";
const input = { day: DAY, time: "8:00", minutes: "25", tag: "", note: "" };

describe("timeOnDay", () => {
  it("puts times before the start of the day on the next date", () => {
    expect(timeOnDay(DAY, "9:00", "04:00")).toBe(T0);
    expect(timeOnDay(DAY, "04:00", "04:00")).toBe(new Date(2026, 2, 10, 4).getTime());
    expect(timeOnDay(DAY, "1:30", "04:00")).toBe(new Date(2026, 2, 11, 1, 30).getTime());
  });
});

describe("addPastSession", () => {
  const testContext = useTestContext();

  it("logs a completed focus session with its tag and note", () => {
    const ctx = testContext();
    addPastSession(ctx, { ...input, tag: "writing", note: " draft " });
    const [session] = sessionsOn(ctx, DAY);
    expect(session).toMatchObject({
      kind: "focus",
      status: "completed",
      startedAt: T0 - 60 * MINUTE,
      endedAt: T0 - 35 * MINUTE,
      plannedMs: 25 * MINUTE,
      note: "draft",
      tagId: ctx.store.tags.findByName("writing")?.id,
    });
  });

  it.each([
    [{ time: "25:00" }, "Start must be a time"],
    [{ time: "" }, "Start must be a time"],
    [{ minutes: "0" }, "from 1 to 600"],
    [{ minutes: "601" }, "from 1 to 600"],
    [{ minutes: "ten" }, "from 1 to 600"],
    [{ time: "8:50" }, "end in the future"],
    [{ note: "x".repeat(1001), tag: "new" }, "at most 1000"],
    [{ tag: "x".repeat(41) }, "at most 40"],
  ])("refuses %o and saves nothing", (change, message) => {
    const ctx = testContext();
    expect(() => addPastSession(ctx, { ...input, ...change })).toThrow(message);
    expect(ctx.store.sessions.listAll()).toEqual([]);
    expect(ctx.store.tags.list()).toEqual([]);
  });

  it("may touch other sessions but not overlap them", () => {
    const ctx = testContext();
    ctx.store.sessions.insert(finished("before", T0 - 85 * MINUTE));
    ctx.store.sessions.insert(finished("after", T0 - 35 * MINUTE));
    addPastSession(ctx, input);
    expect(sessionsOn(ctx, DAY)).toHaveLength(3);
    expect(() => addPastSession(ctx, { ...input, time: "8:10", minutes: "5" })).toThrow(
      "Overlaps the focus session from 08:00 to 08:25",
    );
  });

  it("doesn't overlap the running session", () => {
    const ctx = testContext();
    ctx.store.sessions.insert(
      startSession({
        id: "now",
        kind: "focus",
        now: T0 - 10 * MINUTE,
        settings: DEFAULT_SETTINGS,
      }),
    );
    expect(() => addPastSession(ctx, { ...input, time: "8:30" })).toThrow("from 08:50 to now");
  });
});

describe("deleteSession", () => {
  const testContext = useTestContext();

  it("deletes finished sessions only", () => {
    const ctx = testContext();
    ctx.store.sessions.insert(finished("a", T0 - 30 * MINUTE));
    const { session } = startTimer(ctx);
    expect(() => deleteSession(ctx, session.id)).toThrow("still going");
    deleteSession(ctx, "a");
    expect(sessionsOn(ctx, DAY).map((s) => s.id)).toEqual([session.id]);
    expect(() => deleteSession(ctx, "a")).toThrow("no longer exists");
  });
});
