import {
  DEFAULT_SETTINGS,
  pauseSession,
  type Session,
  settle,
  startSession,
} from "@open-pomodoro/core";
import { describe, expect, it } from "vitest";
import { StorageError } from "./errors.js";
import { tags } from "./schema.js";
import { createSessionRepository } from "./sessions.js";
import { MINUTE, T0, useMemoryDatabase } from "./test-helpers.js";

const start = (id: string, now = T0, kind: Session["kind"] = "focus") =>
  startSession({ id, kind, now, settings: DEFAULT_SETTINGS });

/** A session that ran its full length. */
const done = (id: string, now: number) => settle(start(id, now), now + 60 * MINUTE);

describe("session repository", () => {
  const memoryDb = useMemoryDatabase();
  const setup = () => {
    const db = memoryDb();
    return { db, repo: createSessionRepository(db) };
  };

  it("round-trips every field of a session", () => {
    const { db, repo } = setup();
    db.insert(tags).values({ id: "t1", name: "writing" }).run();
    const session: Session = {
      ...done("s1", T0),
      tagId: "t1",
      note: "chapter 3",
      pausedTotalMs: 2 * MINUTE,
      interruptionsInternal: 2,
      interruptionsExternal: 1,
    };

    repo.insert(session);

    expect(repo.findById("s1")).toEqual(session);
  });

  it("returns undefined for an unknown id", () => {
    expect(setup().repo.findById("nope")).toBeUndefined();
  });

  it("drops properties that aren't part of a session", () => {
    const { repo } = setup();
    repo.insert({ ...done("s1", T0), extra: true } as Session);
    expect(repo.findById("s1")).not.toHaveProperty("extra");
  });

  describe("findActive", () => {
    it("finds a running session", () => {
      const { repo } = setup();
      repo.insert(done("old", T0 - 60 * MINUTE));
      repo.insert(start("s1"));
      expect(repo.findActive()?.id).toBe("s1");
    });

    it("finds a paused session", () => {
      const { repo } = setup();
      repo.insert(pauseSession(start("s1"), T0 + MINUTE));
      expect(repo.findActive()).toMatchObject({
        id: "s1",
        status: "paused",
        pausedAt: T0 + MINUTE,
      });
    });

    it("returns undefined when every session is finished", () => {
      const { repo } = setup();
      repo.insert(done("s1", T0));
      expect(repo.findActive()).toBeUndefined();
    });
  });

  describe("listBetween and listAll", () => {
    it("lists sessions that started in [from, to), oldest first", () => {
      const { repo } = setup();
      repo.insert(done("late", T0 + 120 * MINUTE));
      repo.insert(done("before", T0 - 1));
      repo.insert(done("first", T0));
      repo.insert(done("at-end", T0 + 180 * MINUTE));

      const ids = repo.listBetween(T0, T0 + 180 * MINUTE).map((s) => s.id);
      expect(ids).toEqual(["first", "late"]);
    });

    it("orders sessions that start at the same time by id", () => {
      const { repo } = setup();
      repo.insert(done("b", T0));
      repo.insert(done("a", T0));
      expect(repo.listAll().map((s) => s.id)).toEqual(["a", "b"]);
    });

    it("returns empty lists for an empty database", () => {
      const { repo } = setup();
      expect(repo.listAll()).toEqual([]);
      expect(repo.listBetween(0, Number.MAX_SAFE_INTEGER)).toEqual([]);
    });
  });

  describe("insert", () => {
    it("refuses a second active session", () => {
      const { repo } = setup();
      repo.insert(start("s1"));
      expect(() => repo.insert(start("s2", T0 + MINUTE))).toThrow(
        new StorageError("Another session is already running or paused"),
      );
    });

    it("refuses a duplicate id", () => {
      const { repo } = setup();
      repo.insert(done("s1", T0));
      expect(() => repo.insert(done("s1", T0 + 60 * MINUTE))).toThrow(
        new StorageError("Session s1 already exists"),
      );
    });

    it("refuses an unknown tag", () => {
      const { repo } = setup();
      expect(() => repo.insert({ ...done("s1", T0), tagId: "ghost" })).toThrow(
        new StorageError("Unknown tag ghost"),
      );
    });

    it("reports other constraint failures with the session id", () => {
      const { repo } = setup();
      expect(() => repo.insert({ ...done("s1", T0), endedAt: T0 - 1 })).toThrow(
        /Could not save session s1: .*sessions_ends_after_start/,
      );
    });
  });

  describe("update", () => {
    it("stores the new state of a session", () => {
      const { repo } = setup();
      const running = start("s1");
      repo.insert(running);

      const paused = pauseSession(running, T0 + MINUTE);
      repo.update(paused);

      expect(repo.findById("s1")).toEqual(paused);
    });

    it("fails for a session that isn't stored", () => {
      const { repo } = setup();
      expect(() => repo.update(done("s1", T0))).toThrow(new StorageError("Session s1 not found"));
    });

    it("refuses to reactivate a session while another one is active", () => {
      const { repo } = setup();
      repo.insert(done("old", T0 - 60 * MINUTE));
      repo.insert(start("s1"));
      const reopened: Session = {
        ...done("old", T0 - 60 * MINUTE),
        status: "running",
        endedAt: null,
      };
      expect(() => repo.update(reopened)).toThrow(
        new StorageError("Another session is already running or paused"),
      );
    });

    it("refuses an unknown tag", () => {
      const { repo } = setup();
      repo.insert(done("s1", T0));
      expect(() => repo.update({ ...done("s1", T0), tagId: "ghost" })).toThrow(
        new StorageError("Unknown tag ghost"),
      );
    });
  });

  describe("delete", () => {
    it("removes a session and reports whether it existed", () => {
      const { repo } = setup();
      repo.insert(done("s1", T0));
      expect(repo.delete("s1")).toBe(true);
      expect(repo.delete("s1")).toBe(false);
      expect(repo.findById("s1")).toBeUndefined();
    });
  });
});
