import { describe, expect, it } from "vitest";
import { createMetaRepository } from "./meta.js";
import { useMemoryDatabase } from "./test-helpers.js";

describe("meta repository", () => {
  const memoryDb = useMemoryDatabase();

  it("stores, overwrites and deletes values", () => {
    const repo = createMetaRepository(memoryDb());
    expect(repo.get("lastBackupAt")).toBeUndefined();

    repo.set("lastBackupAt", "1");
    repo.set("lastBackupAt", "2");
    expect(repo.get("lastBackupAt")).toBe("2");

    expect(repo.delete("lastBackupAt")).toBe(true);
    expect(repo.delete("lastBackupAt")).toBe(false);
    expect(repo.get("lastBackupAt")).toBeUndefined();
  });
});
