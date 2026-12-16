import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { bundledMigrationsFolder } from "./context.js";

describe("bundledMigrationsFolder", () => {
  it("finds migrations shipped next to the bundle", () => {
    const dist = mkdtempSync(join(tmpdir(), "pomo-dist-"));
    try {
      mkdirSync(join(dist, "migrations"));
      const url = pathToFileURL(join(dist, "main.mjs")).href;
      expect(bundledMigrationsFolder(url)).toBe(join(dist, "migrations"));
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("returns undefined when run from source", () => {
    expect(bundledMigrationsFolder()).toBeUndefined();
  });
});
