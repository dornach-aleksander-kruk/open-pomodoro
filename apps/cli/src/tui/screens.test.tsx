import { cleanup } from "ink-testing-library";
import { afterEach, describe, expect, it } from "vitest";
import { finished, MINUTE, T0, type TestContext, useTestContext } from "../test-helpers.js";
import { getStatus, startTimer } from "../timer.js";
import { ctrl, DOWN, ENTER, ESC, LEFT, open, RIGHT, TAB, UP } from "./test-app.js";

const PAGE_UP = "\x1b[5~";
const PAGE_DOWN = "\x1b[6~";
const SHIFT_TAB = "\x1b[Z";
const DAY = 24 * 60 * MINUTE;

const testContext = useTestContext();
// Registered after useTestContext, so it runs first and no poll hits a closed database.
afterEach(cleanup);

const height = (frame: string) => frame.split("\n").length;
async function openSmall(ctx: TestContext) {
  const app = await open(ctx);
  Object.assign(app.stdout, { rows: 24 });
  Object.defineProperty(app.stdout, "columns", { value: 80, configurable: true });
  app.stdout.emit("resize");
  return app;
}

describe("navigation", () => {
  it("switches views with 1-4 and shows the running session in each", async () => {
    const { press, see, frame } = await open(testContext());
    await press(" ", "2");
    await see("Streak");
    expect(frame()).toContain("Focus 25:00");
    await press("3");
    await see("(today)");
    await press("4");
    await see("Daily goal");
    await press("1");
    await see("space pause");
    await press(" ", "2");
    await see("Focus 25:00 paused");
  });

  it("shows help for each view and comes back to the same place", async () => {
    const { press, see } = await open(testContext());
    await press("3", LEFT);
    await see("Mon 2026-03-09");
    await press("?");
    await see("add a focus session you forgot");
    await press("4");
    await see("Mon 2026-03-09");
  });

  it("announces the end of a session in any view", async () => {
    const ctx = testContext();
    const { press, see, model } = await open(ctx);
    await press(" ");
    for (const view of ["2", "3", "4"]) {
      await press(view);
      ctx.advance(getStatus(ctx).session?.remainingMs ?? 0);
      model.poll();
      await see(/Focus done|Break over/);
      await press("1", " ");
    }
  });
});

describe("stats", () => {
  it("shows today, the week, tags, the streak and a heatmap in 24 rows", async () => {
    const ctx = testContext();
    ctx.store.settings.set("dailyGoal", 2);
    ctx.store.tags.insert({ id: "t1", name: "writing", color: null, archived: false });
    ctx.store.sessions.insert(finished("a", T0 - DAY, { tagId: "t1" }));
    ctx.store.sessions.insert(finished("b", T0 - DAY + 30 * MINUTE, { tagId: "t1" }));
    ctx.store.sessions.insert(finished("c", T0 - 60 * MINUTE, { interruptionsInternal: 2 }));
    ctx.store.sessions.insert(finished("d", T0 - 30 * MINUTE, { status: "abandoned" }));
    const { press, see, frame } = await openSmall(ctx);
    await press("2");
    await see("Today 1/2 · 25m focus · 1 abandoned · interruptions 2 internal");
    expect(frame()).toContain("Streak 1 day · longest 1 day");
    expect(frame()).toContain("Week 2026-03-09 – 2026-03-15 · 3 done · 1h 15m · 75% completed");
    expect(frame()).toContain(`Mon ${"█".repeat(24)}│  2`);
    expect(frame()).toContain(`Tue ${"█".repeat(12)}${" ".repeat(12)}│  1`);
    expect(frame()).toContain("2 · 50m writing");
    expect(frame()).toContain("1 · 25m no tag");
    expect(frame()).toContain("Mar");
    expect(height(frame())).toBeLessThan(24);
  });

  it("goes to earlier weeks and back, but not past this one", async () => {
    const { press, see, frame } = await open(testContext());
    await press("2", LEFT, "z");
    await see("Week 2026-03-02");
    expect(frame()).toContain("Streak 0 days");
    await press(RIGHT, RIGHT);
    await see("Week 2026-03-09");
  });

  it("drops the heatmap in a very low terminal", async () => {
    const { press, see, frame, stdout } = await open(testContext());
    Object.assign(stdout, { rows: 20 });
    stdout.emit("resize");
    await press("2");
    await see("Week 2026");
    expect(frame()).not.toContain("· · ·");
  });
});

describe("history", () => {
  const seed = (ctx: TestContext) => {
    ctx.store.sessions.insert(finished("a", T0 - 60 * MINUTE, { note: "first" }));
    ctx.store.sessions.insert(
      finished("b", T0 - 35 * MINUTE, { kind: "short_break", plannedMs: 5 * MINUTE }),
    );
    ctx.store.sessions.insert(finished("c", T0 - 30 * MINUTE));
  };

  it("lists a day's sessions, including the running one, and moves between days", async () => {
    const ctx = testContext();
    seed(ctx);
    startTimer(ctx, { kind: "focus" });
    const { press, see, frame } = await open(ctx);
    await press("3");
    await see("Tue 2026-03-10 (today) · 2 completed");
    expect(frame()).toMatch(/08:00–08:25 {2}Focus +completed +25m {2}first/);
    expect(frame()).toMatch(/08:25–08:30 {2}Short break/);
    expect(frame()).toMatch(/› 09:00–now +Focus +running/);
    await press(LEFT);
    await see("No sessions on this day");
    await press("d", UP, PAGE_UP);
    await see("2026-03-02");
    await press(PAGE_DOWN, RIGHT, RIGHT);
    await see("(today)");
  });

  it("deletes a session after asking", async () => {
    const ctx = testContext();
    seed(ctx);
    const { press, see } = await open(ctx);
    await press("3", UP, UP, UP, DOWN, "d");
    await see("Delete the short break from 08:25?");
    await press("n");
    expect(ctx.store.sessions.findById("b")).toBeDefined();
    await press("d", "y");
    await see("Session deleted");
    expect(ctx.store.sessions.findById("b")).toBeUndefined();
  });

  it("won't delete the running session", async () => {
    const ctx = testContext();
    startTimer(ctx);
    const { press, see } = await open(ctx);
    await press("3", "d", "y");
    await see("still going");
    expect(getStatus(ctx).state).toBe("running");
  });

  it("edits the note and tag of a focus session, without changing the next one's tag", async () => {
    const ctx = testContext();
    seed(ctx);
    ctx.store.tags.insert({ id: "t1", name: "code", color: null, archived: false });
    const { press, see, model } = await open(ctx);
    await press("3", "n", "x", ESC, "n", "late note", ENTER);
    await see("Note saved");
    await press("t");
    await see("Tag for the focus session from 08:30");
    await press(DOWN, ENTER);
    await see("code");
    expect(ctx.store.sessions.findById("c")).toMatchObject({ note: "late note", tagId: "t1" });
    expect(model.getSnapshot().tag).toBeNull();
    await press("t", UP, ENTER);
    expect(ctx.store.sessions.findById("c")?.tagId).toBeNull();
    await press("t", "new", ENTER);
    expect(ctx.store.tags.findByName("new")?.id).toBe(ctx.store.sessions.findById("c")?.tagId);
    await press(UP, "t");
    await see("Only focus sessions have tags and notes");
  });

  it("adds a forgotten session, explaining what's wrong until it's right", async () => {
    const ctx = testContext();
    const { press, see } = await open(ctx);
    await press("3", "a");
    await see("Add a completed focus session on 2026-03-10");
    await see("› Start");
    await press("8:50", ENTER);
    // Marked with more than color, for terminals without it.
    await see("› Minutes");
    await press(ENTER, "writing", TAB, "done", ENTER);
    await see("end in the future");
    await press(UP, SHIFT_TAB, UP, UP, ctrl("u"), "8:00", DOWN, DOWN, TAB, TAB, ENTER);
    await see("Focus session from 08:00 added");
    await see(/08:00–08:25 +Focus +completed +25m {2}writing {2}done/);
    await press("a", ESC);
    await see("a add");
  });

  it("fits a long day in 24 rows with every panel", async () => {
    const ctx = testContext();
    for (let i = 0; i < 30; i++) {
      ctx.store.sessions.insert(
        finished(`s${i}`, T0 - (i + 1) * 5 * MINUTE, { plannedMs: 5 * MINUTE }),
      );
      ctx.store.tags.insert({ id: `t${i}`, name: `tag ${i}`, color: null, archived: false });
    }
    const { press, see, frame, model } = await openSmall(ctx);
    await press("3");
    await see("of 30");
    for (const [open, text] of [
      ["", "a add"],
      ["d", "Delete the"],
      ["n", "Note for"],
      ["a", "Add a completed"],
      ["t", "Find or create"],
    ] as const) {
      if (open) await press(open);
      await see(text);
      model.showError("a notice");
      await see("a notice");
      expect(height(frame())).toBeLessThan(24);
      await press(ESC);
    }
  });
});

describe("settings", () => {
  it("changes values with the arrows, enter and r", async () => {
    const ctx = testContext();
    const { press, see } = await openSmall(ctx);
    const load = () => ctx.store.settings.load();
    await press("4", UP, RIGHT);
    await see("26 (default 25)");
    await press(LEFT, LEFT);
    expect(load().focusMinutes).toBe(24);
    await press("r", "z");
    expect(load().focusMinutes).toBe(25);
    await press(ENTER, ctrl("u"), "50", ENTER);
    await see("50 (default 25)");
    await press(ENTER, "0", ESC);
    expect(load().focusMinutes).toBe(50);
    await press(ENTER, ctrl("u"), "999", ENTER);
    await see("focusMinutes: Too big");
    expect(load().focusMinutes).toBe(50);
  });

  it("switches booleans and cycles through weekdays, and only types the time", async () => {
    const ctx = testContext();
    const { press, see, frame } = await openSmall(ctx);
    const load = () => ctx.store.settings.load();
    await press("4", DOWN, DOWN, DOWN, DOWN, DOWN, " ");
    await see("on (default off)");
    expect(load().autoStartBreaks).toBe(true);
    await press(ENTER);
    expect(load().autoStartBreaks).toBe(false);
    await press(DOWN, DOWN, DOWN, DOWN, RIGHT);
    expect(load().dayStartsAt).toBe("04:00");
    await press(DOWN, DOWN, LEFT, LEFT);
    await see("Sat (default Mon)");
    expect(load().weekStartsOn).toBe(6);
    await press(ENTER);
    expect(load().weekStartsOn).toBe(0);
    expect(height(frame())).toBeLessThan(24);
  });
});
