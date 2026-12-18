import type { Tag } from "@open-pomodoro/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Alert } from "../alerts.js";
import { finished, MINUTE, T0, type TestContext, useTestContext } from "../test-helpers.js";
import { getStatus, startTimer } from "../timer.js";
import { TimerModel } from "./model.js";

const writing: Tag = { id: "t1", name: "writing", color: null, archived: false };

describe("TimerModel", () => {
  const testContext = useTestContext();
  const alert = vi.fn<Alert>(async () => {});
  beforeEach(() => alert.mockClear());

  const open = (ctx: TestContext) => new TimerModel(ctx, alert);
  const notice = (model: TimerModel) => model.getSnapshot().notice;
  const state = (model: TimerModel) => model.getSnapshot().status.state;

  it("starts, pauses and resumes with one key", () => {
    const model = open(testContext());
    expect(state(model)).toBe("idle");
    model.toggle();
    expect(state(model)).toBe("running");
    model.toggle();
    expect(state(model)).toBe("paused");
    model.toggle();
    expect(state(model)).toBe("running");
  });

  it("sees changes made by another process", () => {
    const ctx = testContext();
    const model = open(ctx);
    const listener = vi.fn();
    const unsubscribe = model.subscribe(listener);
    startTimer(ctx);
    model.poll();
    expect(state(model)).toBe("running");
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    model.poll();
    expect(listener).toHaveBeenCalledOnce();
  });

  describe("when a session runs out", () => {
    it("announces it and waits for the user by default", () => {
      const ctx = testContext();
      const model = open(ctx);
      model.toggle();
      ctx.advance(25 * MINUTE);
      model.poll();
      expect(alert).toHaveBeenCalledExactlyOnceWith(
        "Focus done",
        "Time for a short break. 1/16 today.",
        expect.objectContaining({ sound: true }),
      );
      expect(notice(model)?.text).toBe("Focus done. Time for a short break.");
      expect(state(model)).toBe("idle");
      model.poll();
      expect(alert).toHaveBeenCalledOnce();

      model.toggle();
      ctx.advance(5 * MINUTE);
      model.poll();
      expect(notice(model)?.text).toBe("Break over. Time to focus.");
    });

    it("says when the daily goal is reached", () => {
      const ctx = testContext();
      ctx.store.settings.set("dailyGoal", 1);
      const model = open(ctx);
      model.toggle();
      ctx.advance(25 * MINUTE);
      model.poll();
      expect(notice(model)?.text).toContain("Daily goal reached!");
    });

    it("starts the break and the next focus session if set to, keeping the tag", () => {
      const ctx = testContext();
      ctx.store.tags.insert(writing);
      ctx.store.settings.set("autoStartBreaks", true);
      ctx.store.settings.set("autoStartFocus", true);
      const model = open(ctx);
      model.pickTag(writing, null);
      model.toggle();
      ctx.advance(25 * MINUTE);
      model.poll();
      expect(model.getSnapshot().status.session).toMatchObject({ kind: "short_break", tag: null });
      expect(model.getSnapshot().tag).toEqual(writing);
      ctx.advance(5 * MINUTE);
      model.poll();
      expect(model.getSnapshot().status.session).toMatchObject({ kind: "focus", tag: "writing" });
    });

    it("doesn't auto-start over a session another process started", () => {
      const ctx = testContext();
      ctx.store.settings.set("autoStartBreaks", true);
      const model = open(ctx);
      model.toggle();
      ctx.advance(25 * MINUTE);
      const { session } = startTimer(ctx, { kind: "focus" });
      model.poll();
      expect(alert).toHaveBeenCalledOnce();
      expect(model.getSnapshot().status.session?.id).toBe(session.id);
    });

    it("gives way when another process starts one at the same moment", () => {
      const ctx = testContext();
      ctx.store.settings.set("autoStartBreaks", true);
      const model = open(ctx);
      model.toggle();
      ctx.advance(25 * MINUTE);
      alert.mockImplementationOnce(async () => void startTimer(ctx, { kind: "focus" }));
      model.poll();
      expect(model.getSnapshot().status.session?.kind).toBe("focus");
    });

    it("lets unexpected errors through while auto-starting", () => {
      const ctx = testContext();
      ctx.store.settings.set("autoStartBreaks", true);
      const model = open(ctx);
      model.toggle();
      ctx.advance(25 * MINUTE);
      vi.spyOn(ctx.store.sessions, "insert").mockImplementationOnce(() => {
        throw new TypeError("bug");
      });
      expect(() => model.poll()).toThrow("bug");
    });

    it("only mentions one that ended long ago, without alert or auto-start", () => {
      const ctx = testContext();
      ctx.store.settings.set("autoStartBreaks", true);
      startTimer(ctx);
      ctx.advance(2 * 60 * MINUTE);
      const model = open(ctx);
      expect(notice(model)?.text).toBe("Focus ended at 09:25, while you were away");
      expect(alert).not.toHaveBeenCalled();
      expect(state(model)).toBe("idle");
    });

    it("announces it rather than starting the next one when space comes just then", () => {
      const ctx = testContext();
      const model = open(ctx);
      model.toggle();
      ctx.advance(25 * MINUTE);
      model.toggle();
      expect(state(model)).toBe("idle");
      expect(notice(model)?.text).toContain("Focus done");
    });
  });

  it("skips a running break and one that's only due", () => {
    const ctx = testContext();
    ctx.store.sessions.insert(finished("a", T0 - 30 * MINUTE));
    const model = open(ctx);
    model.skip();
    expect(notice(model)).toEqual({ text: "Short break skipped", tone: "info" });
    expect(model.getSnapshot().status.next.kind).toBe("focus");
    model.skip();
    expect(notice(model)).toEqual({ text: "There's no break to skip", tone: "error" });
    startTimer(ctx, { kind: "long_break" });
    model.skip();
    expect(notice(model)?.text).toBe("Long break skipped");
    model.clearNotice();
    expect(notice(model)).toBeNull();
    model.clearNotice();
  });

  it("abandons a focus session", () => {
    const model = open(testContext());
    model.toggle();
    model.abandon();
    expect(state(model)).toBe("idle");
    expect(notice(model)?.text).toContain("Focus abandoned");
  });

  it("logs interruptions", () => {
    const model = open(testContext());
    model.interrupt("internal");
    expect(notice(model)?.tone).toBe("error");
    model.toggle();
    model.interrupt("internal");
    expect(notice(model)?.text).toBe("Internal interruption logged");
    model.interrupt("external");
    expect(notice(model)?.text).toBe("External interruption logged");
    expect(model.getSnapshot().status.session?.interruptions).toEqual({ internal: 1, external: 1 });
  });

  it("notes the running focus session or the last one", () => {
    const ctx = testContext();
    const model = open(ctx);
    expect(model.noteTarget()).toBeUndefined();
    model.toggle();
    expect(model.noteTarget()?.id).toBe("s1");
    ctx.advance(25 * MINUTE);
    model.poll();
    model.toggle();
    expect(model.noteTarget()?.id).toBe("s1");
    model.setNote("s1", "done");
    expect(notice(model)?.text).toBe("Note saved");
    expect(model.noteTarget()?.note).toBe("done");
    model.setNote("s1", "");
    expect(notice(model)?.text).toBe("Note removed");
  });

  it("lets unexpected errors through", () => {
    const ctx = testContext();
    const model = open(ctx);
    vi.spyOn(ctx.store.sessions, "insert").mockImplementationOnce(() => {
      throw new TypeError("bug");
    });
    expect(() => model.toggle()).toThrow("bug");
  });

  describe("tags", () => {
    it("tags the running session and the ones after it", () => {
      const ctx = testContext();
      const model = open(ctx);
      model.toggle();
      model.createTag("deep work", model.tagTarget());
      expect(model.getSnapshot().tag?.name).toBe("deep work");
      ctx.advance(25 * MINUTE);
      model.poll();
      expect(model.tagTarget()).toBeNull();
      expect(model.getSnapshot().tag?.name).toBe("deep work");
    });

    it("tags the session the picker was opened for, even if it ends meanwhile", () => {
      const ctx = testContext();
      ctx.store.tags.insert(writing);
      const model = open(ctx);
      model.toggle();
      const target = model.tagTarget();
      ctx.advance(25 * MINUTE);
      model.poll();
      model.pickTag(writing, target);
      expect(ctx.store.sessions.findById("s1")).toMatchObject({ status: "completed", tagId: "t1" });
    });

    it("remembers the tag of today's last focus session, unless it's archived", () => {
      const ctx = testContext();
      ctx.store.tags.insert(writing);
      ctx.store.sessions.insert(finished("a", T0 - 30 * MINUTE, { tagId: "t1" }));
      const model = open(ctx);
      expect(model.getSnapshot().tag).toEqual(writing);
      model.toggleArchived(writing);
      expect(notice(model)?.text).toBe("writing archived");
      expect(model.getSnapshot().tag).toBeNull();
      expect(model.tags()).toEqual([]);
      const [archived] = model.tags(true);
      model.toggleArchived(archived as Tag);
      expect(notice(model)?.text).toBe("writing restored");
    });

    it("removes the tag and restores an archived one that's picked again", () => {
      const ctx = testContext();
      const archived = ctx.store.tags.insert({ ...writing, archived: true });
      const model = open(ctx);
      model.toggle();
      model.pickTag(archived, model.tagTarget());
      expect(model.getSnapshot().tag).toEqual(writing);
      model.pickTag(null, model.tagTarget());
      expect(getStatus(ctx).session?.tag).toBeNull();
      expect(model.getSnapshot().tag).toBeNull();
    });

    it("renames a tag and explains a bad name", () => {
      const ctx = testContext();
      ctx.store.tags.insert(writing);
      ctx.store.tags.insert({ ...writing, id: "t2", name: "code" });
      const model = open(ctx);
      model.renameTag(writing, " blog  posts ");
      expect(notice(model)?.text).toBe("Renamed writing to blog posts");
      model.renameTag(writing, "  ");
      expect(notice(model)).toEqual({ text: "A tag name can't be empty", tone: "error" });
      model.renameTag(writing, "CODE");
      expect(notice(model)?.text).toContain("already exists");
      model.createTag("x".repeat(41), null);
      expect(notice(model)?.text).toContain("at most 40");
    });

    it("carries on without a tag that was deleted elsewhere", () => {
      const ctx = testContext();
      ctx.store.tags.insert(writing);
      const model = open(ctx);
      model.pickTag(writing, null);
      ctx.store.tags.delete("t1");
      model.toggle();
      expect(model.getSnapshot()).toMatchObject({ tag: null, status: { state: "running" } });
    });
  });

  describe("start", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("polls every second, in step with the countdown", () => {
      const ctx = testContext();
      const model = open(ctx);
      model.toggle();
      ctx.advance(700);
      model.poll();
      const poll = vi.spyOn(model, "poll");
      const stop = model.start();
      vi.advanceTimersByTime(299);
      expect(poll).not.toHaveBeenCalled();
      ctx.advance(300);
      vi.advanceTimersByTime(1);
      expect(poll).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(1000);
      expect(poll).toHaveBeenCalledTimes(2);
      stop();
      vi.advanceTimersByTime(5000);
      expect(poll).toHaveBeenCalledTimes(2);
    });

    it("polls every second while idle", () => {
      const model = open(testContext());
      const poll = vi.spyOn(model, "poll");
      const stop = model.start();
      vi.advanceTimersByTime(3000);
      expect(poll).toHaveBeenCalledTimes(3);
      stop();
    });
  });
});
