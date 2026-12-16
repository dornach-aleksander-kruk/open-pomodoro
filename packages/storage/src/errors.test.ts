import { describe, expect, it } from "vitest";
import { StorageError, sqliteMessage } from "./errors.js";

describe("sqliteMessage", () => {
  it("prefers the SQLite error that a Drizzle error wraps", () => {
    const error = new Error("Failed query: insert ...", { cause: new Error("UNIQUE failed") });
    expect(sqliteMessage(error)).toBe("UNIQUE failed");
  });

  it("falls back to the error's own message", () => {
    expect(sqliteMessage(new Error("disk I/O error"))).toBe("disk I/O error");
  });

  it("describes values that aren't errors", () => {
    expect(sqliteMessage("boom")).toBe("boom");
  });
});

describe("StorageError", () => {
  it("is named for log output", () => {
    expect(new StorageError("x").name).toBe("StorageError");
  });
});
