import {
  type DayKey,
  dayKeyOf,
  dayRange,
  type DaySummary,
  goalStreak,
  type RangeSummary,
  type Streak,
  summarizeDays,
  summarizeRange,
  summarizeTags,
} from "@open-pomodoro/core";
import type { Context } from "./context.js";

export interface DayRange {
  from: DayKey;
  to: DayKey;
}

export interface Stats {
  days: DaySummary[];
  summary: RangeSummary;
  tags: { tag: string | null; completedFocus: number; focusMs: number }[];
}

function sessionsIn(ctx: Context, { from, to }: DayRange, dayStartsAt: string) {
  return ctx.store.sessions.listBetween(
    dayRange(from, dayStartsAt).start,
    dayRange(to, dayStartsAt).end,
  );
}

/** One summary per day in the range, both ends included. */
export function daysIn(ctx: Context, range: DayRange): DaySummary[] {
  const settings = ctx.store.settings.load();
  return summarizeDays(sessionsIn(ctx, range, settings.dayStartsAt), range, settings);
}

export function collectStats(ctx: Context, range: DayRange): Stats {
  const settings = ctx.store.settings.load();
  const sessions = sessionsIn(ctx, range, settings.dayStartsAt);
  const days = summarizeDays(sessions, range, settings);
  const names = new Map(ctx.store.tags.list({ includeArchived: true }).map((t) => [t.id, t.name]));
  const tags = summarizeTags(sessions).map(({ tagId, completedFocus, focusMs }) => ({
    tag: tagId === null ? null : (names.get(tagId) ?? null),
    completedFocus,
    focusMs,
  }));
  return { days, summary: summarizeRange(days), tags };
}

/** Goal streaks over the whole history. */
export function currentStreak(ctx: Context): Streak {
  const settings = ctx.store.settings.load();
  const today = dayKeyOf(ctx.now(), settings.dayStartsAt);
  return goalStreak(ctx.store.sessions.listAll(), today, settings);
}
