import type { Settings } from "./settings.js";

export const SESSION_KINDS = ["focus", "short_break", "long_break"] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export const ACTIVE_STATUSES = ["running", "paused"] as const;
/**
 * - completed: the timer ran out; a completed focus session counts toward the goal.
 * - abandoned: stopped early; logged, but a Pomodoro is indivisible, so it doesn't count.
 * - skipped: a break the user chose not to take.
 */
export const FINISHED_STATUSES = ["completed", "abandoned", "skipped"] as const;
export const SESSION_STATUSES = [...ACTIVE_STATUSES, ...FINISHED_STATUSES] as const;

export type ActiveStatus = (typeof ACTIVE_STATUSES)[number];
export type FinishedStatus = (typeof FINISHED_STATUSES)[number];
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export type InterruptionKind = "internal" | "external";

export const MAX_NOTE_LENGTH = 1000;

/**
 * One focus session or break. All times are epoch milliseconds, and the
 * remaining time is always derived from them, never from counting ticks,
 * so a session survives suspend, restarts and several processes at once.
 */
export interface Session {
  id: string;
  kind: SessionKind;
  status: SessionStatus;
  plannedMs: number;
  startedAt: number;
  /** Set once the session is finished. */
  endedAt: number | null;
  /** Set while the session is paused. */
  pausedAt: number | null;
  /** Total time spent in finished pauses. */
  pausedTotalMs: number;
  tagId: string | null;
  note: string | null;
  interruptionsInternal: number;
  interruptionsExternal: number;
}

export class SessionError extends Error {
  override name = "SessionError";
}

const MINUTE = 60_000;

export function plannedMsFor(kind: SessionKind, settings: Settings): number {
  switch (kind) {
    case "focus":
      return settings.focusMinutes * MINUTE;
    case "short_break":
      return settings.shortBreakMinutes * MINUTE;
    case "long_break":
      return settings.longBreakMinutes * MINUTE;
  }
}

export function isActive(session: Session): boolean {
  return session.status === "running" || session.status === "paused";
}

export function isFinished(session: Session): boolean {
  return !isActive(session);
}

export interface StartOptions {
  id: string;
  kind: SessionKind;
  now: number;
  settings: Settings;
  tagId?: string | null;
  /** Overrides the length from settings, e.g. `pomo start --minutes 50`. */
  plannedMs?: number;
}

export function startSession(options: StartOptions): Session {
  const plannedMs = options.plannedMs ?? plannedMsFor(options.kind, options.settings);
  if (!Number.isInteger(plannedMs) || plannedMs <= 0) {
    throw new SessionError(`Session length must be a positive number of ms, got ${plannedMs}`);
  }
  return {
    id: options.id,
    kind: options.kind,
    status: "running",
    plannedMs,
    startedAt: options.now,
    endedAt: null,
    pausedAt: null,
    pausedTotalMs: 0,
    tagId: options.tagId ?? null,
    note: null,
    interruptionsInternal: 0,
    interruptionsExternal: 0,
  };
}

/** Time actually worked (pauses excluded), capped at the planned length. */
export function elapsedMs(session: Session, now: number): number {
  const end = session.endedAt ?? session.pausedAt ?? now;
  const raw = end - session.startedAt - session.pausedTotalMs;
  return Math.min(session.plannedMs, Math.max(0, raw));
}

export function remainingMs(session: Session, now: number): number {
  return session.plannedMs - elapsedMs(session, now);
}

/** When a running session will end, given no further pauses. */
export function dueAt(session: Session): number {
  return session.startedAt + session.pausedTotalMs + session.plannedMs;
}

export function isDue(session: Session, now: number): boolean {
  return session.status === "running" && now >= dueAt(session);
}

/**
 * Completes a running session whose time is up. The end time is when the
 * timer actually ran out, not `now`, so a session that ended while the
 * laptop was asleep gets the right end time. Other sessions are returned unchanged.
 */
export function settle(session: Session, now: number): Session {
  if (!isDue(session, now)) return session;
  return { ...session, status: "completed", endedAt: dueAt(session) };
}

function assertNotDue(session: Session, now: number, action: string): void {
  if (isDue(session, now)) {
    throw new SessionError(`Cannot ${action}: the session has already run out`);
  }
}

export function pauseSession(session: Session, now: number): Session {
  if (session.status !== "running") {
    throw new SessionError(`Cannot pause a session that is ${session.status}`);
  }
  assertNotDue(session, now, "pause");
  return { ...session, status: "paused", pausedAt: now };
}

export function resumeSession(session: Session, now: number): Session {
  if (session.status !== "paused" || session.pausedAt === null) {
    throw new SessionError(`Cannot resume a session that is ${session.status}`);
  }
  return {
    ...session,
    status: "running",
    pausedAt: null,
    pausedTotalMs: session.pausedTotalMs + Math.max(0, now - session.pausedAt),
  };
}

function finishEarly(session: Session, now: number, status: FinishedStatus): Session {
  const pausedTotalMs =
    session.pausedAt === null
      ? session.pausedTotalMs
      : session.pausedTotalMs + Math.max(0, now - session.pausedAt);
  return { ...session, status, endedAt: now, pausedAt: null, pausedTotalMs };
}

/** Stops a session before its time is up. It is logged but doesn't count toward the goal. */
export function abandonSession(session: Session, now: number): Session {
  if (!isActive(session)) {
    throw new SessionError(`Cannot abandon a session that is ${session.status}`);
  }
  assertNotDue(session, now, "abandon");
  return finishEarly(session, now, "abandoned");
}

/** Ends a break early. Focus sessions can't be skipped, only abandoned. */
export function skipBreak(session: Session, now: number): Session {
  if (session.kind === "focus") {
    throw new SessionError("Cannot skip a focus session; abandon it instead");
  }
  if (!isActive(session)) {
    throw new SessionError(`Cannot skip a break that is ${session.status}`);
  }
  assertNotDue(session, now, "skip");
  return finishEarly(session, now, "skipped");
}

export function addInterruption(session: Session, kind: InterruptionKind): Session {
  if (session.kind !== "focus" || !isActive(session)) {
    throw new SessionError("Interruptions can only be logged during a focus session");
  }
  return kind === "internal"
    ? { ...session, interruptionsInternal: session.interruptionsInternal + 1 }
    : { ...session, interruptionsExternal: session.interruptionsExternal + 1 };
}

/** Sets or clears (empty text) the note. Works on finished sessions too. */
export function setNote(session: Session, note: string | null): Session {
  const text = note?.trim() ?? "";
  if (text.length > MAX_NOTE_LENGTH) {
    throw new SessionError(`A note can be at most ${MAX_NOTE_LENGTH} characters`);
  }
  return { ...session, note: text === "" ? null : text };
}

export function setTag(session: Session, tagId: string | null): Session {
  return { ...session, tagId };
}
