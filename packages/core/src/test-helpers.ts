import { DEFAULT_SETTINGS } from "./settings.js";
import type { Session, SessionKind } from "./session.js";

export const MINUTE = 60_000;

/** 2026-03-10 09:00 local time (Europe/Warsaw in tests). */
export const T0 = new Date(2026, 2, 10, 9, 0).getTime();

let counter = 0;

/** A finished session, for stats and import/export tests. */
export function finished(
  overrides: Partial<Session> & { kind?: SessionKind; startedAt?: number } = {},
): Session {
  const kind = overrides.kind ?? "focus";
  const plannedMs =
    overrides.plannedMs ??
    (kind === "focus"
      ? DEFAULT_SETTINGS.focusMinutes
      : kind === "short_break"
        ? DEFAULT_SETTINGS.shortBreakMinutes
        : DEFAULT_SETTINGS.longBreakMinutes) * MINUTE;
  const startedAt = overrides.startedAt ?? T0;
  return {
    id: `s${++counter}`,
    kind,
    status: "completed",
    plannedMs,
    startedAt,
    endedAt: startedAt + plannedMs,
    pausedAt: null,
    pausedTotalMs: 0,
    tagId: null,
    note: null,
    interruptionsInternal: 0,
    interruptionsExternal: 0,
    ...overrides,
  };
}
