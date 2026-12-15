import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import { App } from "./app.js";

describe("App", () => {
  it("renders the app name", () => {
    const { lastFrame } = render(<App />);
    expect(lastFrame()).toContain("open-pomodoro");
  });
});
