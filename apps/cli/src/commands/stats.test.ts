import { DEFAULT_SETTINGS, startSession } from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { finished, MINUTE, run, T0, type TestContext, useTestContext } from "../test-helpers.js";

const DAY = 24 * 60 * MINUTE;

/** T0 is Tuesday 2026-03-10, 09:00. */
function seed(ctx: TestContext) {
  ctx.store.tags.insert({ id: "w", name: "writing", color: null, archived: false });
  ctx.store.tags.insert({ id: "old", name: "old", color: null, archived: true });
  ctx.store.sessions.insert(finished("mon1", T0 - DAY, { tagId: "w" }));
  ctx.store.sessions.insert(
    finished("tue1", T0 - 2 * 60 * MINUTE, { tagId: "w", interruptionsInternal: 2 }),
  );
  ctx.store.sessions.insert(finished("tue2", T0 - 60 * MINUTE, { tagId: "old" }));
  ctx.store.sessions.insert(
    finished("tue3", T0 - 30 * MINUTE, {
      status: "abandoned",
      endedAt: T0 - 20 * MINUTE,
      interruptionsExternal: 1,
    }),
  );
  ctx.store.sessions.insert(
    finished("brk", T0 - 90 * MINUTE, { kind: "short_break", plannedMs: 5 * MINUTE }),
  );
}

describe("pomo stats", () => {
  const testContext = useTestContext();

  it("shows today by default", async () => {
    const ctx = testContext();
    seed(ctx);
    expect(await run(ctx, "stats")).toEqual({
      code: 0,
      err: "",
      out: [
        "Stats for 2026-03-10",
        "",
        "Focus sessions: 2 completed, 1 abandoned (67% completed)",
        "Focus time: 50m · breaks: 5m",
        "Goal: 2/16",
        "Interruptions: 2 internal, 1 external",
        "Streak: 0 days (longest 0)",
        "",
        "Tags",
        "  writing    1 · 25m",
        "  old        1 · 25m",
        "",
      ].join("\n"),
    });
  });

  it("marks a day whose goal is met and counts the streak", async () => {
    const ctx = testContext();
    ctx.store.settings.set("dailyGoal", 1);
    seed(ctx);
    const out = (await run(ctx, "stats", "--today")).out;
    expect(out).toContain("Goal: 2/1 ✓\n");
    expect(out).toContain("Streak: 2 days (longest 2)\n");
  });

  it("shows an empty day without interruptions or tags", async () => {
    expect((await run(testContext(), "stats")).out).toBe(
      [
        "Stats for 2026-03-10",
        "",
        "Focus sessions: 0 completed, 0 abandoned",
        "Focus time: 0m · breaks: 0m",
        "Goal: 0/16",
        "Streak: 0 days (longest 0)",
        "",
      ].join("\n"),
    );
  });

  it("shows this week day by day, from weekStartsOn", async () => {
    const ctx = testContext();
    ctx.store.settings.set("dailyGoal", 1);
    seed(ctx);
    const out = (await run(ctx, "stats", "--week")).out;
    expect(out).toContain("Stats for 2026-03-09 – 2026-03-15\n");
    expect(out).toContain("Goal met on 2 of 7 days · 0.4 per day\n");
    expect(out).toContain(
      "Mon 2026-03-09    1/1 ✓\nTue 2026-03-10    2/1 ✓\nWed 2026-03-11    0/1\n",
    );
    expect(out).toContain("Sun 2026-03-15    0/1\n");
  });

  it("shows a custom range, ending today when --to is left out", async () => {
    const ctx = testContext();
    seed(ctx);
    expect((await run(ctx, "stats", "--from", "2026-03-09")).out).toContain(
      "Stats for 2026-03-09 – 2026-03-10\n",
    );
    expect((await run(ctx, "stats", "--from", "2026-03-01", "--to", "2026-03-09")).out).toContain(
      "Focus sessions: 1 completed, 0 abandoned (100% completed)\n",
    );
  });

  it("counts a session that ran out while pomo was closed", async () => {
    const ctx = testContext();
    ctx.store.sessions.insert(
      startSession({ id: "run", kind: "focus", now: T0, settings: DEFAULT_SETTINGS }),
    );
    ctx.advance(60 * MINUTE);
    expect((await run(ctx, "stats")).out).toContain("Focus sessions: 1 completed");
  });

  it("prints JSON with days, tags and streak", async () => {
    const ctx = testContext();
    seed(ctx);
    const json = JSON.parse((await run(ctx, "stats", "--week", "--json")).out) as {
      from: string;
      to: string;
      summary: { completedFocus: number; bestDay: string | null };
      days: unknown[];
      tags: unknown[];
      streak: unknown;
    };
    expect(json).toMatchObject({
      from: "2026-03-09",
      to: "2026-03-15",
      summary: { completedFocus: 3, bestDay: "2026-03-10" },
      streak: { current: 0, longest: 0 },
    });
    expect(json.days).toHaveLength(7);
    expect(json.tags).toEqual([
      { tag: "writing", completedFocus: 2, focusMs: 50 * MINUTE },
      { tag: "old", completedFocus: 1, focusMs: 25 * MINUTE },
    ]);
  });

  it("names sessions without a tag, and a tag that was deleted, as untagged", async () => {
    const ctx = testContext();
    ctx.store.sessions.insert(finished("a", T0 - 60 * MINUTE));
    const out = (await run(ctx, "stats")).out;
    expect(out).toContain("Tags\n  (no tag)    1 · 25m\n");
    const json = JSON.parse((await run(ctx, "stats", "--json")).out) as {
      summary: { bestDay: string | null };
      tags: { tag: string | null }[];
    };
    expect(json.tags[0]?.tag).toBeNull();
  });

  it("has no best day when nothing was completed", async () => {
    const json = JSON.parse((await run(testContext(), "stats", "--json")).out) as {
      summary: { bestDay: string | null };
    };
    expect(json.summary.bestDay).toBeNull();
  });

  it.each([
    [["--today", "--week"], "Use only one of --today, --week or --from/--to"],
    [["--week", "--from", "2026-03-01"], "Use only one of --today, --week or --from/--to"],
    [["--to", "2026-03-01"], "--to needs --from"],
    [["--from", "2026-02-30"], "Invalid date 2026-02-30: expected YYYY-MM-DD"],
    [["--from", "2026-03-01", "--to", "march"], "Invalid date march: expected YYYY-MM-DD"],
    [["--from", "2026-03-05", "--to", "2026-03-01"], "--from must not be after --to"],
  ])("rejects %j", async (args, message) => {
    expect(await run(testContext(), "stats", ...args)).toMatchObject({
      code: 1,
      err: `pomo: ${message}\n`,
    });
  });
});
