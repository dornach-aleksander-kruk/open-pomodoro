import { describe, expect, it } from "vitest";
import { StorageError } from "./errors.js";
import { createSessionRepository } from "./sessions.js";
import { createTagRepository } from "./tags.js";
import { MINUTE, T0, useMemoryDatabase } from "./test-helpers.js";

describe("tag repository", () => {
  const memoryDb = useMemoryDatabase();
  const setup = () => {
    const db = memoryDb();
    return { db, repo: createTagRepository(db) };
  };

  it("inserts a tag with defaults and normalized color", () => {
    const { repo } = setup();
    const tag = repo.insert({ id: "t1", name: " writing ", color: "#FF8800", archived: false });
    expect(tag).toEqual({ id: "t1", name: "writing", color: "#ff8800", archived: false });
    expect(repo.findById("t1")).toEqual(tag);
  });

  it("returns undefined for an unknown id or name", () => {
    const { repo } = setup();
    expect(repo.findById("nope")).toBeUndefined();
    expect(repo.findByName("nope")).toBeUndefined();
  });

  it("rejects an invalid tag", () => {
    const { repo } = setup();
    expect(() => repo.insert({ id: "t1", name: "x", color: "orange", archived: false })).toThrow(
      new StorageError("Invalid tag: Expected a color as #rrggbb"),
    );
  });

  it("rejects a name already taken, ignoring case, also for Polish letters", () => {
    const { repo } = setup();
    repo.insert({ id: "t1", name: "Żółw", color: null, archived: false });
    expect(() => repo.insert({ id: "t2", name: "żÓŁW", color: null, archived: false })).toThrow(
      new StorageError('A tag named "Żółw" already exists'),
    );
  });

  it("rejects a duplicate id", () => {
    const { repo } = setup();
    repo.insert({ id: "t1", name: "a", color: null, archived: false });
    expect(() => repo.insert({ id: "t1", name: "b", color: null, archived: false })).toThrow(
      /Could not save tag t1: .*UNIQUE constraint failed: tags.id/,
    );
  });

  it("finds a tag by name as typed on the command line", () => {
    const { repo } = setup();
    repo.insert({ id: "t1", name: "deep work", color: null, archived: false });
    expect(repo.findByName("  Deep   WORK ")?.id).toBe("t1");
  });

  it("lists tags by name, hiding archived ones unless asked", () => {
    const { repo } = setup();
    repo.insert({ id: "1", name: "reading", color: null, archived: false });
    repo.insert({ id: "2", name: "admin", color: null, archived: true });
    repo.insert({ id: "3", name: "coding", color: null, archived: false });

    expect(repo.list().map((t) => t.name)).toEqual(["coding", "reading"]);
    expect(repo.list({ includeArchived: true }).map((t) => t.name)).toEqual([
      "admin",
      "coding",
      "reading",
    ]);
  });

  describe("update", () => {
    it("renames, recolors and archives a tag", () => {
      const { repo } = setup();
      repo.insert({ id: "t1", name: "writng", color: null, archived: false });
      repo.update({ id: "t1", name: "writing", color: "#00aa00", archived: true });
      expect(repo.findById("t1")).toEqual({
        id: "t1",
        name: "writing",
        color: "#00aa00",
        archived: true,
      });
    });

    it("allows changing only the case of its own name", () => {
      const { repo } = setup();
      repo.insert({ id: "t1", name: "writing", color: null, archived: false });
      expect(repo.update({ id: "t1", name: "Writing", color: null, archived: false }).name).toBe(
        "Writing",
      );
    });

    it("rejects a name used by another tag", () => {
      const { repo } = setup();
      repo.insert({ id: "t1", name: "a", color: null, archived: false });
      repo.insert({ id: "t2", name: "b", color: null, archived: false });
      expect(() => repo.update({ id: "t2", name: "A", color: null, archived: false })).toThrow(
        new StorageError('A tag named "a" already exists'),
      );
    });

    it("fails for a tag that isn't stored", () => {
      const { repo } = setup();
      expect(() => repo.update({ id: "t1", name: "a", color: null, archived: false })).toThrow(
        new StorageError("Tag t1 not found"),
      );
    });
  });

  it("deletes a tag, leaving its sessions untagged", () => {
    const { db, repo } = setup();
    const sessions = createSessionRepository(db);
    repo.insert({ id: "t1", name: "a", color: null, archived: false });
    sessions.insert({
      id: "s1",
      kind: "focus",
      status: "completed",
      plannedMs: 25 * MINUTE,
      startedAt: T0,
      endedAt: T0 + 25 * MINUTE,
      pausedAt: null,
      pausedTotalMs: 0,
      tagId: "t1",
      note: null,
      interruptionsInternal: 0,
      interruptionsExternal: 0,
    });

    expect(repo.delete("t1")).toBe(true);
    expect(repo.delete("t1")).toBe(false);
    expect(sessions.findById("s1")?.tagId).toBeNull();
  });
});
