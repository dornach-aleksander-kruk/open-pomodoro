import { render } from "ink-testing-library";
import { expect, vi } from "vitest";
import type { TestContext } from "../test-helpers.js";
import { App } from "./app.js";
import { TimerModel } from "./model.js";

export const ENTER = "\r";
export const ESC = "\x1b";
export const UP = "\x1b[A";
export const DOWN = "\x1b[B";
export const RIGHT = "\x1b[C";
export const LEFT = "\x1b[D";
export const HOME = "\x1b[H";
export const END = "\x1b[F";
export const DELETE = "\x1b[3~";
export const BACKSPACE = "\x7f";
export const TAB = "\t";
export const ctrl = (letter: string) => String.fromCharCode(letter.charCodeAt(0) - 96);

/** Renders the whole app over a test context. */
export async function open(ctx: TestContext) {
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
