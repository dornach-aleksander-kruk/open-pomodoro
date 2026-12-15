import { type DayKey, dayKeyOf } from "./calendar.js";
import { isFinished, type Session, type SessionKind } from "./session.js";
import type { Settings } from "./settings.js";

export interface CyclePlan {
  /** What to start next. */
  nextKind: SessionKind;
  /** Completed focus sessions since the last long break, today. */
  completedSinceLongBreak: number;
  /** Focus sessions still to complete before the next long break (0 when it is due now). */
  untilLongBreak: number;
}

/**
 * Works out the next phase from today's history:
 * - after a completed focus session comes a break, and every
 *   `longBreakEvery`-th one earns a long break;
 * - after an abandoned focus session comes another focus session;
 * - after any break comes focus.
 * A long break (taken, skipped or abandoned) and a new day both reset the cycle.
 */
export function planNext(
  sessions: readonly Session[],
  settings: Settings,
  today: DayKey,
): CyclePlan {
  const todays = sessions
    .filter((s) => isFinished(s) && dayKeyOf(s.startedAt, settings.dayStartsAt) === today)
    .sort((a, b) => a.startedAt - b.startedAt);

  let completed = 0;
  let last: Session | undefined;
  for (const session of todays) {
    if (session.kind === "focus" && session.status === "completed") completed += 1;
    if (session.kind === "long_break") completed = 0;
    last = session;
  }

  const every = settings.longBreakEvery;
  const longBreakDue = completed > 0 && completed % every === 0;

  let nextKind: SessionKind = "focus";
  if (last?.kind === "focus" && last.status === "completed") {
    nextKind = longBreakDue ? "long_break" : "short_break";
  }

  return {
    nextKind,
    completedSinceLongBreak: completed,
    untilLongBreak: longBreakDue ? 0 : every - (completed % every),
  };
}
