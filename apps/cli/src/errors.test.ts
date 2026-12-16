import { SessionError } from "@open-pomodoro/core";
import { StorageError } from "@open-pomodoro/storage";
import { describe, expect, it } from "vitest";
import { CliError, isUserError } from "./errors.js";

describe("isUserError", () => {
  it("accepts errors the user can act on", () => {
    expect(isUserError(new CliError("x"))).toBe(true);
    expect(isUserError(new StorageError("x"))).toBe(true);
    expect(isUserError(new SessionError("x"))).toBe(true);
  });

  it("rejects bugs", () => {
    expect(isUserError(new TypeError("x"))).toBe(false);
    expect(isUserError("x")).toBe(false);
  });

  it("names CliError", () => {
    expect(new CliError("x").name).toBe("CliError");
  });
});
