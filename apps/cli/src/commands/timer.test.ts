import { DEFAULT_SETTINGS, startSession } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { finished, MINUTE, run, T0, useTestContext } from "../test-helpers.js";

describe("timer commands", () => {
  const testContext = useTestContext();

  describe("pomo start", () => {
    it("starts a focus session by default", async () => {
      const ctx = testContext();
      expect(await run(ctx, "start")).toEqual({ code: 0, out: "Focus started · 25:00\n", err: "" });
      expect(ctx.store.sessions.findActive()).toMatchObject({
        id: "s1",
        kind: "focus",
        status: "running",
        startedAt: T0,
        plannedMs: 25 * MINUTE,
      });
    });

    it("starts the break that's due after a completed focus session", async () => {
      const ctx = testContext();
      ctx.store.sessions.insert(finished("a", T0 - 30 * MINUTE));
      expect((await run(ctx, "start")).out).toBe("Short break started · 5:00\n");
    });

    it("starts a long break after every fourth focus session", async () => {
      const ctx = testContext();
      for (let i = 0; i < 4; i++) {
        ctx.store.sessions.insert(finished(`f${i}`, T0 - (4 - i) * 30 * MINUTE));
      }
      expect((await run(ctx, "start")).out).toBe("Long break started · 15:00\n");
    });

    it("uses the length from settings", async () => {
      const ctx = testContext();
      ctx.store.settings.set("focusMinutes", 50);
      expect((await run(ctx, "start")).out).toBe("Focus started · 50:00\n");
    });

    it.each([
      ["focus", "Focus", "25:00"],
      ["short", "Short break", "5:00"],
      ["long", "Long break", "15:00"],
    ])("starts --kind %s", async (kind, label, clock) => {
      const ctx = testContext();
      expect((await run(ctx, "start", "--kind", kind)).out).toBe(`${label} started · ${clock}\n`);
    });

    it("rejects an unknown kind", async () => {
      const ctx = testContext();
      const result = await run(ctx, "start", "--kind", "nap");
      expect(result.code).toBe(1);
      expect(result.err).toContain("Allowed choices are focus, short, long");
    });

    it("takes the length from --minutes", async () => {
      const ctx = testContext();
      expect((await run(ctx, "start", "-m", "50")).out).toBe("Focus started · 50:00\n");
    });

    it.each([["0"], ["601"]])("rejects --minutes %s", async (minutes) => {
      const result = await run(testContext(), "start", "--minutes", minutes);
      expect(result).toMatchObject({
        code: 1,
        err: "pomo: Minutes must be a whole number from 1 to 600\n",
      });
    });

    it.each([["1.5"], ["abc"], ["-3"]])(
      "rejects --minutes %s as not a whole number",
      async (minutes) => {
        const result = await run(testContext(), "start", `--minutes=${minutes}`);
        expect(result.code).toBe(1);
        expect(result.err).toContain("Expected a whole number.");
      },
    );

    it("creates a tag that doesn't exist yet", async () => {
      const ctx = testContext();
      expect((await run(ctx, "start", "--tag", "deep  work")).out).toBe(
        "Focus started · 25:00 · deep work (new tag)\n",
      );
      const tag = ctx.store.tags.findByName("deep work");
      expect(ctx.store.sessions.findActive()?.tagId).toBe(tag?.id);
    });

    it("uses an existing tag, matching its name ignoring case", async () => {
      const ctx = testContext();
      ctx.store.tags.insert({ id: "t1", name: "Writing", color: null, archived: false });
      expect((await run(ctx, "start", "-t", "writing")).out).toBe(
        "Focus started · 25:00 · Writing\n",
      );
      expect(ctx.store.sessions.findActive()?.tagId).toBe("t1");
    });

    it("rejects an empty tag name", async () => {
      const result = await run(testContext(), "start", "--tag", "  ");
      expect(result).toMatchObject({ code: 1, err: "pomo: A tag name can't be empty\n" });
    });

    it("refuses while a focus session is running", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      ctx.advance(5 * MINUTE);
      expect(await run(ctx, "start")).toMatchObject({
        code: 1,
        err: 'pomo: A focus session is already running (20:00 left). Finish it or use "pomo abandon" first.\n',
      });
    });

    it("refuses while a break is paused, suggesting skip", async () => {
      const ctx = testContext();
      await run(ctx, "start", "--kind", "short");
      await run(ctx, "pause");
      expect((await run(ctx, "start")).err).toBe(
        'pomo: A short break session is already paused (5:00 left). Finish it or use "pomo skip" first.\n',
      );
    });

    it("starts the next session once the previous one has run out", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      ctx.advance(26 * MINUTE);
      expect((await run(ctx, "start")).out).toBe("Short break started · 5:00\n");
      expect(ctx.store.sessions.findById("s1")).toMatchObject({
        status: "completed",
        endedAt: T0 + 25 * MINUTE,
      });
    });
  });

  describe("pomo pause and resume", () => {
    it("pauses and resumes, not counting the pause", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      ctx.advance(10 * MINUTE);
      expect((await run(ctx, "pause")).out).toBe("Focus paused · 15:00 left\n");
      ctx.advance(30 * MINUTE);
      expect((await run(ctx, "resume")).out).toBe("Focus resumed · 15:00 left\n");
      expect(ctx.store.sessions.findActive()).toMatchObject({
        status: "running",
        pausedTotalMs: 30 * MINUTE,
      });
    });

    it("explains when there is nothing to pause", async () => {
      expect(await run(testContext(), "pause")).toMatchObject({
        code: 1,
        err: "pomo: Nothing to pause: no session is running\n",
      });
    });

    it("explains when the session already ran out", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      ctx.advance(30 * MINUTE);
      expect((await run(ctx, "pause")).err).toBe(
        "pomo: Nothing to pause: the focus session already finished\n",
      );
      expect(ctx.store.sessions.findById("s1")?.status).toBe("completed");
    });

    it("reports a session that's already paused", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      await run(ctx, "pause");
      expect(await run(ctx, "pause")).toMatchObject({
        code: 1,
        err: "pomo: Cannot pause a session that is paused\n",
      });
    });

    it("reports a session that isn't paused", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      expect((await run(ctx, "resume")).err).toBe(
        "pomo: Cannot resume a session that is running\n",
      );
    });
  });

  describe("pomo skip", () => {
    it("ends a break early and says what's next", async () => {
      const ctx = testContext();
      await run(ctx, "start", "--kind", "short");
      ctx.advance(MINUTE);
      expect((await run(ctx, "skip")).out).toBe("Short break skipped · next: focus\n");
      expect(ctx.store.sessions.findById("s1")).toMatchObject({
        status: "skipped",
        endedAt: T0 + MINUTE,
      });
    });

    it("refuses to skip a focus session", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      expect((await run(ctx, "skip")).err).toBe(
        "pomo: Cannot skip a focus session; abandon it instead\n",
      );
    });
  });

  describe("pomo abandon", () => {
    it("stops a focus session early without counting it", async () => {
      const ctx = testContext();
      await run(ctx, "start");
      ctx.advance(10 * MINUTE);
      expect((await run(ctx, "abandon")).out).toBe(
        "Focus abandoned after 10m. It doesn't count toward today's goal.\n",
      );
      expect(ctx.store.sessions.findById("s1")?.status).toBe("abandoned");
      expect((await run(ctx, "status")).out).toBe("Idle · next: focus\nToday: 0/16\n");
    });

    it("abandons a paused session", async () => {
      const ctx = testContext();
      ctx.store.sessions.insert(
        startSession({ id: "x", kind: "focus", now: T0, settings: DEFAULT_SETTINGS }),
      );
      await run(ctx, "pause");
      expect((await run(ctx, "abandon")).code).toBe(0);
    });
  });
});
