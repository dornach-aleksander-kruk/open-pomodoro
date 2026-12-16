import { describe, expect, it, vi } from "vitest";
import { hideSqliteWarning } from "./warnings.js";

function fakeProcess() {
  const emitWarning = vi.fn();
  const target = { emitWarning } as unknown as NodeJS.Process;
  hideSqliteWarning(target);
  return { target, emitWarning };
}

describe("hideSqliteWarning", () => {
  it("hides the node:sqlite experimental warning", () => {
    const { target, emitWarning } = fakeProcess();
    target.emitWarning("SQLite is an experimental feature", "ExperimentalWarning");
    target.emitWarning(new Error("SQLite is an experimental feature"), {
      type: "ExperimentalWarning",
    });
    expect(emitWarning).not.toHaveBeenCalled();
  });

  it("passes other warnings through", () => {
    const { target, emitWarning } = fakeProcess();
    target.emitWarning("Something else is experimental", "ExperimentalWarning");
    target.emitWarning("SQLite is slow", "PerformanceWarning");
    target.emitWarning("SQLite plain");
    expect(emitWarning.mock.calls).toEqual([
      ["Something else is experimental", "ExperimentalWarning"],
      ["SQLite is slow", "PerformanceWarning"],
      ["SQLite plain"],
    ]);
  });
});
