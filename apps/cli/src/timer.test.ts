import { describe, expect, it } from "vitest";
import { finished, MINUTE, T0, useTestContext } from "./test-helpers.js";
import {
  changeTimer,
  getStatus,
  logInterruption,
  noteSession,
  pollTimer,
  skipDueBreak,
  startTimer,
  tagSession,
} from "./timer.js";

const tag = { id: "t1", name: "writing", color: null, archived: false };

describe("timer operations", () => {
  const testContext = useTestContext();

  it("starts a session with an existing tag", () => {
    const ctx = testContext();
    ctx.store.tags.insert(tag);
    startTimer(ctx, { tagId: "t1" });
    expect(getStatus(ctx).session).toMatchObject({ tagId: "t1", tag: "writing" });
  });

  describe("logInterruption", () => {
    it("counts internal and external interruptions", () => {
      const ctx = testContext();
      startTimer(ctx);
      logInterruption(ctx, "internal");
      logInterruption(ctx, "external");
      logInterruption(ctx, "external");
      expect(getStatus(ctx).session?.interruptions).toEqual({ internal: 1, external: 2 });
    });

    it("needs a focus session", () => {
      const ctx = testContext();
      expect(() => logInterruption(ctx, "internal")).toThrow("No focus session is running");
      startTimer(ctx, { kind: "short_break" });
      expect(() => logInterruption(ctx, "internal")).toThrow("during a focus session");
    });
  });

  describe("noteSession and tagSession", () => {
    it("edit the running session and can clear the values", () => {
      const ctx = testContext();
      ctx.store.tags.insert(tag);
      const { session } = startTimer(ctx);
      noteSession(ctx, session.id, " draft ");
      tagSession(ctx, session.id, "t1");
      expect(getStatus(ctx).session).toMatchObject({ note: "draft", tag: "writing" });
      noteSession(ctx, session.id, "");
      tagSession(ctx, session.id, null);
      expect(getStatus(ctx).session).toMatchObject({ note: null, tag: null });
    });

    it("keep a session completed when it ran out while the user was typing", () => {
      const ctx = testContext();
      const { session } = startTimer(ctx);
      ctx.advance(26 * MINUTE);
      noteSession(ctx, session.id, "late");
      expect(ctx.store.sessions.findById(session.id)).toMatchObject({
        status: "completed",
        endedAt: T0 + 25 * MINUTE,
        note: "late",
      });
    });

    it("fail for a session that was deleted", () => {
      expect(() => noteSession(testContext(), "gone", "x")).toThrow("no longer exists");
    });
  });

  describe("skipDueBreak", () => {
    it("logs the due break as skipped and moves on to focus", () => {
      const ctx = testContext();
      ctx.store.sessions.insert(finished("a", T0 - 30 * MINUTE));
      expect(skipDueBreak(ctx)).toMatchObject({ kind: "short_break", status: "skipped" });
      expect(getStatus(ctx)).toMatchObject({ state: "idle", next: { kind: "focus" } });
    });

    it("does nothing when focus is next or a session is active", () => {
      const ctx = testContext();
      expect(() => skipDueBreak(ctx)).toThrow("no break to skip");
      startTimer(ctx);
      expect(() => skipDueBreak(ctx)).toThrow("no break to skip");
    });
  });

  describe("pollTimer", () => {
    it("reports nothing while idle or while the session runs", () => {
      const ctx = testContext();
      expect(pollTimer(ctx, null).finished).toBeUndefined();
      const { session } = startTimer(ctx);
      expect(pollTimer(ctx, session.id).finished).toBeUndefined();
    });

    it("reports a session that ran out, once", () => {
      const ctx = testContext();
      const { session } = startTimer(ctx);
      ctx.advance(25 * MINUTE);
      expect(pollTimer(ctx, session.id).finished).toMatchObject({ id: session.id });
      expect(pollTimer(ctx, null).finished).toBeUndefined();
    });

    it("reports a session that another process completed first", () => {
      const ctx = testContext();
      const { session } = startTimer(ctx);
      ctx.advance(25 * MINUTE);
      getStatus(ctx);
      expect(pollTimer(ctx, session.id).finished).toMatchObject({ id: session.id });
    });

    it("reports a session that ran out while nothing was open", () => {
      const ctx = testContext();
      const { session } = startTimer(ctx);
      ctx.advance(60 * MINUTE);
      expect(pollTimer(ctx, null).finished).toMatchObject({ id: session.id });
    });

    it("doesn't report abandoned or deleted sessions", () => {
      const ctx = testContext();
      const { session } = startTimer(ctx);
      changeTimer(ctx, "abandon");
      expect(pollTimer(ctx, session.id).finished).toBeUndefined();
      ctx.store.sessions.delete(session.id);
      expect(pollTimer(ctx, session.id).finished).toBeUndefined();
    });
  });
});
