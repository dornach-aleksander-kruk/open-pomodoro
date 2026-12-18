import {
  addDays,
  type DayKey,
  dayRange,
  parseTimeOfDay,
  type Session,
  setNote,
  startSession,
} from "@open-pomodoro/core";
import type { Context } from "./context.js";
import { CliError } from "./errors.js";
import { formatTime, kindLabel } from "./format.js";
import { findOrCreateTag, MAX_MINUTES, refreshActive } from "./timer.js";

/** Sessions that started on the given day, oldest first. */
export function sessionsOn(ctx: Context, day: DayKey): Session[] {
  const { start, end } = dayRange(day, ctx.store.settings.load().dayStartsAt);
  return ctx.store.sessions.listBetween(start, end);
}

/** When "HH:MM" happens on a day that starts at `dayStartsAt`: 01:00 is after midnight, so the next date. */
export function timeOnDay(day: DayKey, time: string, dayStartsAt: string): number {
  const padded = time.padStart(5, "0");
  const date = padded < dayStartsAt ? addDays(day, 1) : day;
  const { hours, minutes } = parseTimeOfDay(padded);
  const [year, month, dayOfMonth] = date.split("-").map(Number) as [number, number, number];
  return new Date(year, month - 1, dayOfMonth, hours, minutes).getTime();
}

export interface PastSession {
  day: DayKey;
  /** Start time, "H:MM" or "HH:MM". */
  time: string;
  minutes: string;
  /** Tag name, created if it's new; empty for none. */
  tag: string;
  note: string;
}

/** Logs a completed focus session that the user forgot to time. */
export function addPastSession(ctx: Context, input: PastSession): Session {
  const time = input.time.trim();
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new CliError("Start must be a time such as 9:30");
  }
  const minutes = /^\d+$/.test(input.minutes.trim()) ? Number(input.minutes) : 0;
  if (minutes < 1 || minutes > MAX_MINUTES) {
    throw new CliError(`Minutes must be a whole number from 1 to ${MAX_MINUTES}`);
  }

  refreshActive(ctx);
  const settings = ctx.store.settings.load();
  const now = timeOnDay(input.day, time, settings.dayStartsAt);
  const plannedMs = minutes * 60_000;
  const end = now + plannedMs;
  if (end > ctx.now()) throw new CliError("The session would end in the future");

  const clash = ctx.store.sessions
    .listBetween(0, end)
    .find((s) => (s.endedAt ?? Number.POSITIVE_INFINITY) > now);
  if (clash) {
    const until = clash.endedAt === null ? "now" : formatTime(clash.endedAt);
    throw new CliError(
      `Overlaps the ${kindLabel(clash.kind).toLowerCase()} session from ${formatTime(clash.startedAt)} to ${until}`,
    );
  }

  const started = startSession({ id: ctx.newId(), kind: "focus", now, settings, plannedMs });
  const noted = setNote(started, input.note);
  const tagId = input.tag.trim() === "" ? null : findOrCreateTag(ctx, input.tag).tag.id;
  const session: Session = { ...noted, status: "completed", endedAt: end, tagId };
  ctx.store.sessions.insert(session);
  return session;
}

/** Deletes a finished session. */
export function deleteSession(ctx: Context, id: string): void {
  if (refreshActive(ctx)?.id === id) {
    throw new CliError("This session is still going. Abandon or skip it in the timer instead");
  }
  if (!ctx.store.sessions.delete(id)) throw new CliError("That session no longer exists");
}
