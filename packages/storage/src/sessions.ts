import type { Session } from "@open-pomodoro/core";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import type { Database } from "./database.js";
import { StorageError, sqliteMessage } from "./errors.js";
import { type SessionRow, sessions } from "./schema.js";

function toSession(row: SessionRow): Session {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    plannedMs: row.plannedMs,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    pausedAt: row.pausedAt,
    pausedTotalMs: row.pausedTotalMs,
    tagId: row.tagId,
    note: row.note,
    interruptionsInternal: row.interruptionsInternal,
    interruptionsExternal: row.interruptionsExternal,
  };
}

function toRow(session: Session): SessionRow {
  return toSession(session as SessionRow);
}

function explain(error: unknown, session: Session): never {
  const message = sqliteMessage(error);
  if (message.includes("sessions_one_active")) {
    throw new StorageError("Another session is already running or paused", { cause: error });
  }
  if (message.includes("FOREIGN KEY")) {
    throw new StorageError(`Unknown tag ${String(session.tagId)}`, { cause: error });
  }
  throw new StorageError(`Could not save session ${session.id}: ${message}`, { cause: error });
}

export type SessionRepository = ReturnType<typeof createSessionRepository>;

export function createSessionRepository(db: Database) {
  return {
    findById(id: string): Session | undefined {
      const row = db.select().from(sessions).where(eq(sessions.id, id)).get();
      return row ? toSession(row) : undefined;
    },

    /** The running or paused session, if any. There is at most one. */
    findActive(): Session | undefined {
      const row = db
        .select()
        .from(sessions)
        .where(inArray(sessions.status, ["running", "paused"]))
        .get();
      return row ? toSession(row) : undefined;
    },

    /** Sessions that started in [from, to), oldest first. */
    listBetween(from: number, to: number): Session[] {
      return db
        .select()
        .from(sessions)
        .where(and(gte(sessions.startedAt, from), lt(sessions.startedAt, to)))
        .orderBy(asc(sessions.startedAt), asc(sessions.id))
        .all()
        .map(toSession);
    },

    /** Every session, oldest first. */
    listAll(): Session[] {
      return db
        .select()
        .from(sessions)
        .orderBy(asc(sessions.startedAt), asc(sessions.id))
        .all()
        .map(toSession);
    },

    /** Adds a new session, e.g. one just started or a forgotten one logged afterwards. */
    insert(session: Session): void {
      try {
        db.insert(sessions).values(toRow(session)).run();
      } catch (error) {
        if (sqliteMessage(error).includes("sessions.id")) {
          throw new StorageError(`Session ${session.id} already exists`, { cause: error });
        }
        explain(error, session);
      }
    },

    /** Replaces a stored session with a new state of it (pause, resume, finish, edit). */
    update(session: Session): void {
      const { id, ...values } = toRow(session);
      let changes: number;
      try {
        changes = Number(db.update(sessions).set(values).where(eq(sessions.id, id)).run().changes);
      } catch (error) {
        explain(error, session);
      }
      if (changes === 0) throw new StorageError(`Session ${id} not found`);
    },

    /** Removes a session; returns whether it existed. */
    delete(id: string): boolean {
      return Number(db.delete(sessions).where(eq(sessions.id, id)).run().changes) > 0;
    },
  };
}
