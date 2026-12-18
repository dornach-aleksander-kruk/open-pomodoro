import type { Tag } from "@open-pomodoro/core";
import { cleanup, render } from "ink-testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { finished, MINUTE, T0, type TestContext, useTestContext } from "../test-helpers.js";
import { getStatus, startTimer } from "../timer.js";
import { App, keyHints } from "./app.js";
import { TimerModel } from "./model.js";
import { tagRows, visibleRange } from "./tag-picker.js";
import { insertText, textValue } from "./text-input.js";
import { TimerView } from "./timer-view.js";

const ENTER = "\r";
const ESC = "\x1b";
const UP = "\x1b[A";
const DOWN = "\x1b[B";
const RIGHT = "\x1b[C";
const LEFT = "\x1b[D";
const HOME = "\x1b[H";
const END = "\x1b[F";
const DELETE = "\x1b[3~";
const BACKSPACE = "\x7f";
const TAB = "\t";
const ctrl = (letter: string) => String.fromCharCode(letter.charCodeAt(0) - 96);

const tag = (id: string, name: string, archived = false): Tag => ({
  id,
  name,
  color: null,
  archived,
});

describe("App", () => {
  const testContext = useTestContext();
  // Registered after useTestContext, so it runs first and no poll hits a closed database.
  afterEach(cleanup);

  async function open(ctx: TestContext) {
    const model = new TimerModel(ctx, async () => {});
    const app = render(<App model={model} />);
    const frame = () => app.lastFrame() ?? "";
    const see = (text: string | RegExp) =>
      vi.waitFor(() => expect(frame()).toMatch(text), { interval: 5 });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
    /** Sends keys one by one, as a person would. */
    const press = async (...keys: string[]) => {
      for (const key of keys) {
        app.stdin.write(key);
        // Ink waits a moment after Escape, in case it starts a longer sequence.
        await (key === ESC ? new Promise((resolve) => setTimeout(resolve, 60)) : settle());
      }
    };
    await settle();
    return { ...app, model, frame, see, press };
  }

  it("shows the next session, the goal and the keys while idle", async () => {
    const { frame } = await open(testContext());
    expect(frame()).toContain("Next: focus");
    expect(frame()).toContain("Today 0/16 ○○○○");
    expect(frame()).toContain("Long break after 4 more focus sessions");
    expect(frame()).toContain("space start · t tag");
  });

  it("starts, pauses and resumes with space", async () => {
    const { see, press } = await open(testContext());
    await press(" ");
    await see("space pause · x abandon");
    await press(" ");
    await see("Focus · paused");
    await press(" ");
    await see("space pause");
  });

  it("shows a session started elsewhere", async () => {
    const ctx = testContext();
    const { see, model } = await open(ctx);
    startTimer(ctx);
    model.poll();
    await see("space pause");
  });

  it("logs interruptions with i and e", async () => {
    const { see, press } = await open(testContext());
    await press(" ", "i", "e", "e");
    await see("Interruptions 1 internal, 2 external");
  });

  it("asks before abandoning", async () => {
    const ctx = testContext();
    const { see, press } = await open(ctx);
    await press("x");
    await see("Only a focus session can be abandoned");
    await press(" ", "x");
    await see("Abandon this focus session");
    await press("n");
    expect(getStatus(ctx).state).toBe("running");
    await press("x", "y");
    await see("Focus abandoned");
    expect(getStatus(ctx).state).toBe("idle");
  });

  it("skips a break with s", async () => {
    const ctx = testContext();
    ctx.store.sessions.insert(finished("a", T0 - 30 * MINUTE));
    const { see, press } = await open(ctx);
    await see("s skip break");
    await press("s");
    await see("Short break skipped");
  });

  it("opens and closes help, and clears a notice on the next key", async () => {
    const { see, press, frame } = await open(testContext());
    await press("s");
    await see("no break to skip");
    await press("?");
    await see("any key closes this help");
    expect(frame()).not.toContain("no break to skip");
    await press("q");
    await see("q quit");
  });

  it("ignores other keys and ctrl combinations", async () => {
    const ctx = testContext();
    const { press } = await open(ctx);
    await press("z", ctrl("x"), ctrl("t"));
    expect(getStatus(ctx).state).toBe("idle");
  });

  it("stops polling after q", async () => {
    const ctx = testContext();
    const { press, model } = await open(ctx);
    const stop = vi.fn();
    vi.spyOn(model, "start").mockReturnValue(stop);
    await press("q");
    const poll = vi.spyOn(model, "poll");
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(poll).not.toHaveBeenCalled();
  });

  it("fits the tag picker and help in 24 rows", async () => {
    const ctx = testContext();
    for (let i = 0; i < 10; i++) ctx.store.tags.insert(tag(`t${i}`, `tag ${i}`));
    const { press, frame, see, stdout } = await open(ctx);
    Object.assign(stdout, { rows: 24 });
    stdout.emit("resize");
    await press(" ", "n", "x", ENTER, "i", "t", ctrl("x"), DOWN, ctrl("x"));
    await see("tag 0 archived");
    expect(frame().split("\n").length).toBeLessThan(24);
    expect(frame()).not.toContain("██");
    await press(ESC, "?");
    await see("any key closes");
    expect(frame().split("\n").length).toBeLessThan(24);
    await press("?");
    await see("██");
  });

  describe("note", () => {
    it("needs a focus session", async () => {
      const { see, press } = await open(testContext());
      await press("n");
      await see("No focus session to note yet today");
    });

    it("is edited in place, with the cursor keys", async () => {
      const ctx = testContext();
      const { see, press } = await open(ctx);
      await press(" ", "n");
      await see("Note for the focus session from 09:00");
      await press("b", "d", LEFT, "a", RIGHT, HOME, "x", BACKSPACE, "y", LEFT, DELETE, END, " q");
      await press(ENTER);
      await see("Note bad q");
      expect(getStatus(ctx).session?.note).toBe("bad q");
      await press("n", ctrl("u"), "n", "o", ESC);
      await see("Note bad q");
      await press("n", ctrl("u"), ENTER);
      await see("Note removed");
    });

    it("takes pasted text on one line and refuses one that's too long", async () => {
      const ctx = testContext();
      const { see, press } = await open(ctx);
      await press(" ", "n", "\x1b[200~first\nsecond\x1b[201~", ENTER);
      await see("Note first second");
      await press("n", "x".repeat(1000));
      await see("1012/1000 characters");
      await press(ENTER);
      await see("too long to save");
      expect(getStatus(ctx).session?.note).toBe("first second");
    });
  });

  describe("tags", () => {
    it("creates a tag for the next session", async () => {
      const ctx = testContext();
      const { see, press } = await open(ctx);
      await press("t");
      await see("Tag for the next focus session");
      await press("c", "o", "d", "e");
      await see('› Create "code"');
      await press(ENTER);
      await see("Tag code");
      await press(" ");
      expect(getStatus(ctx).session?.tag).toBe("code");
    });

    it("picks a tag for the running session with the arrows, and removes it", async () => {
      const ctx = testContext();
      ctx.store.tags.insert(tag("t1", "code"));
      ctx.store.tags.insert(tag("t2", "writing"));
      const { see, press } = await open(ctx);
      await press(" ", "t");
      await see("Tag for this session");
      await press(DOWN, DOWN, DOWN, UP, ENTER);
      await see("Tag code");
      await press("t");
      await see("› code");
      await press(UP, ENTER);
      await see("Tag none");
      await press("t", ESC);
      await see("space pause");
    });

    it("renames, archives and restores a tag", async () => {
      const ctx = testContext();
      ctx.store.tags.insert(tag("t1", "code"));
      const { see, press, frame } = await open(ctx);
      await press("t", ctrl("r"), DOWN, ctrl("r"));
      await see("Rename code");
      await press("s", ENTER);
      await see("Renamed code to codes");
      await press(DOWN, ctrl("r"), "x", ESC);
      await see("Find or create");
      await press(DOWN, ctrl("x"));
      await see("codes archived");
      expect(frame()).not.toContain("› codes");
      await press(TAB);
      await see("codes (archived)");
      await press(DOWN, ctrl("z"), ctrl("x"));
      await see("codes restored");
    });
  });
});

describe("tagRows", () => {
  const all = [tag("1", "code"), tag("2", "codecs"), tag("3", "old", true)];

  it("lists tags that aren't archived, with an option for none", () => {
    expect(tagRows(all, "", false).map((r) => r.type)).toEqual(["none", "tag", "tag"]);
    expect(tagRows(all, "", true)).toHaveLength(4);
  });

  it("filters by part of the name and offers to create a new tag", () => {
    expect(tagRows(all, "CODE", false)).toHaveLength(2);
    expect(tagRows(all, " cod ", false).at(-1)).toEqual({ type: "create", name: "cod" });
  });

  it("offers an archived tag when its name is typed in full", () => {
    expect(tagRows(all, "Old", false)).toEqual([{ type: "tag", tag: all[2] }]);
  });
});

it("visibleRange keeps the selected row in view", () => {
  expect(visibleRange(0, 3, 6)).toEqual([0, 3]);
  expect(visibleRange(0, 10, 6)).toEqual([0, 6]);
  expect(visibleRange(5, 10, 6)).toEqual([2, 8]);
  expect(visibleRange(9, 10, 6)).toEqual([4, 10]);
});

it("insertText drops control characters and keeps emoji whole", () => {
  expect(insertText(textValue("a"), "🍅\x07\tb").chars).toEqual(["a", "🍅", " ", "b"]);
});

describe("TimerView", () => {
  const testContext = useTestContext();
  afterEach(cleanup);
  const view = (ctx: TestContext, width = 74) =>
    render(
      <TimerView snapshot={new TimerModel(ctx, async () => {}).getSnapshot()} width={width} />,
    ).lastFrame();

  it("falls back to a plain clock in a narrow terminal", () => {
    expect(view(testContext(), 20)).toContain("25:00");
    expect(view(testContext())).toContain("██████");
  });

  it("shows how far the cycle is", () => {
    const ctx = testContext();
    for (let i = 0; i < 3; i++) {
      ctx.store.sessions.insert(finished(`f${i}`, T0 - (4 - i) * 30 * MINUTE));
    }
    expect(view(ctx)).toContain("Long break after 1 more focus session");
    ctx.store.sessions.insert(finished("f3", T0 - 30 * MINUTE));
    expect(view(ctx)).toContain("Next: long break");
    expect(view(ctx)).not.toContain("more focus");
    startTimer(ctx, { kind: "short_break" });
    expect(view(ctx)).not.toContain("more focus");
    ctx.advance(5 * MINUTE);
    expect(view(ctx)).toContain("Next: focus");
    expect(view(ctx)).not.toContain("more focus");
    startTimer(ctx, { kind: "short_break" });
    expect(keyHints(getStatus(ctx))).toContain("space pause · s skip break");
  });
});
