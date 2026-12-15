import { describe, expect, it } from "vitest";
import {
  abandonSession,
  addInterruption,
  dueAt,
  elapsedMs,
  isActive,
  isDue,
  isFinished,
  MAX_NOTE_LENGTH,
  pauseSession,
  plannedMsFor,
  remainingMs,
  resumeSession,
  type Session,
  SessionError,
  setNote,
  setTag,
  settle,
  skipBreak,
  startSession,
} from "./session.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { MINUTE, T0 } from "./test-helpers.js";

const settings = DEFAULT_SETTINGS;
const focus = (overrides: Partial<Parameters<typeof startSession>[0]> = {}) =>
  startSession({ id: "a", kind: "focus", now: T0, settings, ...overrides });

describe("plannedMsFor", () => {
  it("reads each length from settings", () => {
    const custom = { ...settings, focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 30 };
    expect(plannedMsFor("focus", custom)).toBe(50 * MINUTE);
    expect(plannedMsFor("short_break", custom)).toBe(10 * MINUTE);
    expect(plannedMsFor("long_break", custom)).toBe(30 * MINUTE);
  });
});

describe("startSession", () => {
  it("creates a running session with the planned length from settings", () => {
    expect(focus()).toEqual<Session>({
      id: "a",
      kind: "focus",
      status: "running",
      plannedMs: 25 * MINUTE,
      startedAt: T0,
      endedAt: null,
      pausedAt: null,
      pausedTotalMs: 0,
      tagId: null,
      note: null,
      interruptionsInternal: 0,
      interruptionsExternal: 0,
    });
  });

  it("accepts a tag and a custom length", () => {
    const session = focus({ tagId: "t1", plannedMs: 50 * MINUTE });
    expect(session.tagId).toBe("t1");
    expect(session.plannedMs).toBe(50 * MINUTE);
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects a planned length of %s", (plannedMs) => {
    expect(() => focus({ plannedMs })).toThrow(SessionError);
  });

  it("uses break lengths for breaks", () => {
    expect(startSession({ id: "b", kind: "short_break", now: T0, settings }).plannedMs).toBe(
      5 * MINUTE,
    );
    expect(startSession({ id: "c", kind: "long_break", now: T0, settings }).plannedMs).toBe(
      15 * MINUTE,
    );
  });
});

describe("elapsed and remaining time", () => {
  it("counts from the start time", () => {
    const session = focus();
    expect(elapsedMs(session, T0)).toBe(0);
    expect(elapsedMs(session, T0 + 10 * MINUTE)).toBe(10 * MINUTE);
    expect(remainingMs(session, T0 + 10 * MINUTE)).toBe(15 * MINUTE);
  });

  it("never goes below zero or past the planned length", () => {
    const session = focus();
    expect(elapsedMs(session, T0 - MINUTE)).toBe(0);
    expect(elapsedMs(session, T0 + 3 * 60 * MINUTE)).toBe(25 * MINUTE);
    expect(remainingMs(session, T0 + 3 * 60 * MINUTE)).toBe(0);
  });

  it("freezes while paused and excludes pauses afterwards", () => {
    const paused = pauseSession(focus(), T0 + 10 * MINUTE);
    expect(elapsedMs(paused, T0 + 40 * MINUTE)).toBe(10 * MINUTE);

    const resumed = resumeSession(paused, T0 + 40 * MINUTE);
    expect(resumed.pausedTotalMs).toBe(30 * MINUTE);
    expect(elapsedMs(resumed, T0 + 45 * MINUTE)).toBe(15 * MINUTE);
    expect(dueAt(resumed)).toBe(T0 + 55 * MINUTE);
  });

  it("is fixed once the session is finished", () => {
    const abandoned = abandonSession(focus(), T0 + 7 * MINUTE);
    expect(elapsedMs(abandoned, T0 + 99 * MINUTE)).toBe(7 * MINUTE);
  });
});

describe("isDue and settle", () => {
  it("is due exactly when the planned time has passed", () => {
    const session = focus();
    expect(isDue(session, T0 + 25 * MINUTE - 1)).toBe(false);
    expect(isDue(session, T0 + 25 * MINUTE)).toBe(true);
  });

  it("is never due while paused", () => {
    const paused = pauseSession(focus(), T0 + MINUTE);
    expect(isDue(paused, T0 + 999 * MINUTE)).toBe(false);
    expect(settle(paused, T0 + 999 * MINUTE)).toBe(paused);
  });

  it("leaves a session that isn't due unchanged", () => {
    const session = focus();
    expect(settle(session, T0 + MINUTE)).toBe(session);
  });

  it("completes a due session at the moment it ran out, not at `now`", () => {
    // e.g. the laptop slept through the end of the session
    const settled = settle(focus(), T0 + 8 * 60 * MINUTE);
    expect(settled.status).toBe("completed");
    expect(settled.endedAt).toBe(T0 + 25 * MINUTE);
    expect(elapsedMs(settled, T0 + 8 * 60 * MINUTE)).toBe(25 * MINUTE);
  });

  it("accounts for pauses when completing", () => {
    const resumed = resumeSession(pauseSession(focus(), T0 + 5 * MINUTE), T0 + 15 * MINUTE);
    expect(settle(resumed, T0 + 34 * MINUTE).status).toBe("running");
    expect(settle(resumed, T0 + 40 * MINUTE).endedAt).toBe(T0 + 35 * MINUTE);
  });

  it("leaves finished sessions unchanged", () => {
    const abandoned = abandonSession(focus(), T0 + MINUTE);
    expect(settle(abandoned, T0 + 99 * MINUTE)).toBe(abandoned);
  });
});

describe("pause and resume", () => {
  it("pauses a running session", () => {
    const paused = pauseSession(focus(), T0 + MINUTE);
    expect(paused.status).toBe("paused");
    expect(paused.pausedAt).toBe(T0 + MINUTE);
  });

  it("adds up several pauses", () => {
    let session = focus();
    session = resumeSession(pauseSession(session, T0 + 1 * MINUTE), T0 + 3 * MINUTE);
    session = resumeSession(pauseSession(session, T0 + 5 * MINUTE), T0 + 10 * MINUTE);
    expect(session.pausedTotalMs).toBe(7 * MINUTE);
    expect(session.pausedAt).toBeNull();
  });

  it("rejects pausing a paused, due or finished session", () => {
    const paused = pauseSession(focus(), T0 + MINUTE);
    expect(() => pauseSession(paused, T0 + 2 * MINUTE)).toThrow(
      "Cannot pause a session that is paused",
    );
    expect(() => pauseSession(focus(), T0 + 25 * MINUTE)).toThrow("already run out");
    const abandoned = abandonSession(focus(), T0 + MINUTE);
    expect(() => pauseSession(abandoned, T0 + MINUTE)).toThrow(SessionError);
  });

  it("rejects resuming a session that isn't paused", () => {
    expect(() => resumeSession(focus(), T0 + MINUTE)).toThrow(
      "Cannot resume a session that is running",
    );
  });

  it("ignores clock drift backwards on resume", () => {
    const paused = pauseSession(focus(), T0 + 5 * MINUTE);
    expect(resumeSession(paused, T0 + 4 * MINUTE).pausedTotalMs).toBe(0);
  });
});

describe("abandonSession", () => {
  it("ends a running session now", () => {
    const abandoned = abandonSession(focus(), T0 + 12 * MINUTE);
    expect(abandoned).toMatchObject({ status: "abandoned", endedAt: T0 + 12 * MINUTE });
  });

  it("folds an ongoing pause into the paused total", () => {
    const paused = pauseSession(focus(), T0 + 10 * MINUTE);
    const abandoned = abandonSession(paused, T0 + 30 * MINUTE);
    expect(abandoned).toMatchObject({
      status: "abandoned",
      endedAt: T0 + 30 * MINUTE,
      pausedAt: null,
      pausedTotalMs: 20 * MINUTE,
    });
    expect(elapsedMs(abandoned, T0 + 30 * MINUTE)).toBe(10 * MINUTE);
  });

  it("works for breaks too", () => {
    const pause = startSession({ id: "b", kind: "short_break", now: T0, settings });
    expect(abandonSession(pause, T0 + MINUTE).status).toBe("abandoned");
  });

  it("rejects a finished or due session", () => {
    const abandoned = abandonSession(focus(), T0 + MINUTE);
    expect(() => abandonSession(abandoned, T0 + 2 * MINUTE)).toThrow(
      "Cannot abandon a session that is abandoned",
    );
    expect(() => abandonSession(focus(), T0 + 30 * MINUTE)).toThrow("already run out");
  });
});

describe("skipBreak", () => {
  const shortBreak = () => startSession({ id: "b", kind: "short_break", now: T0, settings });

  it("ends a break early as skipped", () => {
    expect(skipBreak(shortBreak(), T0 + MINUTE)).toMatchObject({
      status: "skipped",
      endedAt: T0 + MINUTE,
    });
  });

  it("can skip a paused break", () => {
    const paused = pauseSession(shortBreak(), T0 + MINUTE);
    expect(skipBreak(paused, T0 + 2 * MINUTE)).toMatchObject({
      status: "skipped",
      pausedTotalMs: MINUTE,
    });
  });

  it("refuses to skip a focus session", () => {
    expect(() => skipBreak(focus(), T0 + MINUTE)).toThrow("abandon it instead");
  });

  it("refuses to skip a finished or due break", () => {
    const skipped = skipBreak(shortBreak(), T0 + MINUTE);
    expect(() => skipBreak(skipped, T0 + MINUTE)).toThrow(SessionError);
    expect(() => skipBreak(shortBreak(), T0 + 5 * MINUTE)).toThrow("already run out");
  });
});

describe("addInterruption", () => {
  it("counts internal and external interruptions separately", () => {
    let session = focus();
    session = addInterruption(session, "internal");
    session = addInterruption(session, "internal");
    session = addInterruption(session, "external");
    expect(session.interruptionsInternal).toBe(2);
    expect(session.interruptionsExternal).toBe(1);
  });

  it("works while paused", () => {
    const paused = pauseSession(focus(), T0 + MINUTE);
    expect(addInterruption(paused, "external").interruptionsExternal).toBe(1);
  });

  it("rejects breaks and finished sessions", () => {
    const pause = startSession({ id: "b", kind: "short_break", now: T0, settings });
    expect(() => addInterruption(pause, "internal")).toThrow(SessionError);
    const abandoned = abandonSession(focus(), T0 + MINUTE);
    expect(() => addInterruption(abandoned, "internal")).toThrow(SessionError);
  });
});

describe("setNote and setTag", () => {
  it("trims notes and clears empty ones", () => {
    expect(setNote(focus(), "  wrote the parser  ").note).toBe("wrote the parser");
    expect(setNote(setNote(focus(), "x"), "   ").note).toBeNull();
    expect(setNote(focus(), null).note).toBeNull();
  });

  it("works on finished sessions", () => {
    const abandoned = abandonSession(focus(), T0 + MINUTE);
    expect(setNote(abandoned, "phone call").note).toBe("phone call");
  });

  it("limits note length", () => {
    expect(setNote(focus(), "x".repeat(MAX_NOTE_LENGTH)).note).toHaveLength(MAX_NOTE_LENGTH);
    expect(() => setNote(focus(), "x".repeat(MAX_NOTE_LENGTH + 1))).toThrow(SessionError);
  });

  it("sets and clears the tag", () => {
    expect(setTag(focus(), "t1").tagId).toBe("t1");
    expect(setTag(focus({ tagId: "t1" }), null).tagId).toBeNull();
  });
});

describe("isActive and isFinished", () => {
  it("classifies statuses", () => {
    const running = focus();
    const paused = pauseSession(running, T0 + MINUTE);
    const abandoned = abandonSession(running, T0 + MINUTE);
    const completed = settle(running, T0 + 25 * MINUTE);
    expect([running, paused].map(isActive)).toEqual([true, true]);
    expect([abandoned, completed].map(isFinished)).toEqual([true, true]);
  });
});

describe("immutability", () => {
  it("never mutates its input", () => {
    const session = Object.freeze(focus());
    expect(() => {
      pauseSession(session, T0 + MINUTE);
      abandonSession(session, T0 + MINUTE);
      addInterruption(session, "internal");
      setNote(session, "x");
      setTag(session, "t");
      settle(session, T0 + 30 * MINUTE);
    }).not.toThrow();
    expect(session.status).toBe("running");
  });
});
