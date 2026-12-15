import { addDays, type DayKey, dayKeyOf, eachDay } from "./calendar.js";
import { elapsedMs, isFinished, type Session } from "./session.js";
import type { Settings } from "./settings.js";

export interface DaySummary {
  day: DayKey;
  /** Completed focus sessions: the ones that count toward the goal. */
  completedFocus: number;
  abandonedFocus: number;
  /** Time in completed focus sessions. */
  focusMs: number;
  /** Time in breaks of any status. */
  breakMs: number;
  interruptionsInternal: number;
  interruptionsExternal: number;
  goal: number;
  goalMet: boolean;
}

function emptyDay(day: DayKey, goal: number): DaySummary {
  return {
    day,
    completedFocus: 0,
    abandonedFocus: 0,
    focusMs: 0,
    breakMs: 0,
    interruptionsInternal: 0,
    interruptionsExternal: 0,
    goal,
    goalMet: false,
  };
}

/**
 * One summary per day from `from` to `to` (both included), with empty days
 * filled in, so charts and heatmaps get a continuous series. Only finished
 * sessions count, each toward the day it started on.
 */
export function summarizeDays(
  sessions: readonly Session[],
  range: { from: DayKey; to: DayKey },
  settings: Settings,
): DaySummary[] {
  const byDay = new Map(
    eachDay(range.from, range.to).map((d) => [d, emptyDay(d, settings.dailyGoal)]),
  );

  for (const session of sessions) {
    if (!isFinished(session)) continue;
    const summary = byDay.get(dayKeyOf(session.startedAt, settings.dayStartsAt));
    if (!summary) continue;
    const ms = elapsedMs(session, session.endedAt ?? session.startedAt);

    if (session.kind === "focus") {
      if (session.status === "completed") {
        summary.completedFocus += 1;
        summary.focusMs += ms;
      } else {
        summary.abandonedFocus += 1;
      }
      summary.interruptionsInternal += session.interruptionsInternal;
      summary.interruptionsExternal += session.interruptionsExternal;
    } else {
      summary.breakMs += ms;
    }
  }

  const days = [...byDay.values()];
  for (const summary of days) summary.goalMet = summary.completedFocus >= summary.goal;
  return days;
}

export interface RangeSummary {
  days: number;
  completedFocus: number;
  abandonedFocus: number;
  focusMs: number;
  breakMs: number;
  interruptionsInternal: number;
  interruptionsExternal: number;
  daysGoalMet: number;
  /** Completed focus sessions per day in the range. */
  averagePerDay: number;
  /** Completed / (completed + abandoned) focus sessions, or null when there were none. */
  completionRate: number | null;
  /** The day with the most completed focus sessions, or null when there were none. */
  bestDay: DaySummary | null;
}

export function summarizeRange(days: readonly DaySummary[]): RangeSummary {
  const total = (pick: (d: DaySummary) => number) => days.reduce((sum, d) => sum + pick(d), 0);
  const completedFocus = total((d) => d.completedFocus);
  const abandonedFocus = total((d) => d.abandonedFocus);
  const attempted = completedFocus + abandonedFocus;
  const bestDay = days.reduce<DaySummary | null>(
    (best, d) =>
      d.completedFocus > 0 && (!best || d.completedFocus > best.completedFocus) ? d : best,
    null,
  );

  return {
    days: days.length,
    completedFocus,
    abandonedFocus,
    focusMs: total((d) => d.focusMs),
    breakMs: total((d) => d.breakMs),
    interruptionsInternal: total((d) => d.interruptionsInternal),
    interruptionsExternal: total((d) => d.interruptionsExternal),
    daysGoalMet: days.filter((d) => d.goalMet).length,
    averagePerDay: days.length === 0 ? 0 : completedFocus / days.length,
    completionRate: attempted === 0 ? null : completedFocus / attempted,
    bestDay,
  };
}

export interface TagSummary {
  /** null for sessions without a tag. */
  tagId: string | null;
  completedFocus: number;
  focusMs: number;
}

/** Completed focus sessions per tag, the busiest first. */
export function summarizeTags(sessions: readonly Session[]): TagSummary[] {
  const byTag = new Map<string | null, TagSummary>();
  for (const session of sessions) {
    if (session.kind !== "focus" || session.status !== "completed") continue;
    const summary = byTag.get(session.tagId) ?? {
      tagId: session.tagId,
      completedFocus: 0,
      focusMs: 0,
    };
    summary.completedFocus += 1;
    summary.focusMs += elapsedMs(session, session.endedAt ?? session.startedAt);
    byTag.set(session.tagId, summary);
  }
  return [...byTag.values()].sort(
    (a, b) => b.completedFocus - a.completedFocus || b.focusMs - a.focusMs,
  );
}

export interface Streak {
  /** Consecutive days with the goal met, ending today (or yesterday while today is still in progress). */
  current: number;
  longest: number;
}

/**
 * Goal streaks over the whole history. Today only adds to the current
 * streak once its goal is met; until then it doesn't break the streak.
 */
export function goalStreak(
  sessions: readonly Session[],
  today: DayKey,
  settings: Settings,
): Streak {
  const starts = sessions
    .filter(isFinished)
    .map((s) => dayKeyOf(s.startedAt, settings.dayStartsAt))
    .sort();
  const first = starts[0];
  if (first === undefined || first > today) return { current: 0, longest: 0 };

  const days = summarizeDays(sessions, { from: first, to: today }, settings);

  let longest = 0;
  let run = 0;
  for (const day of days) {
    run = day.goalMet ? run + 1 : 0;
    longest = Math.max(longest, run);
  }

  const todayMet = days.at(-1)?.goalMet ?? false;
  let current = 0;
  let cursor = todayMet ? today : addDays(today, -1);
  const metDays = new Set(days.filter((d) => d.goalMet).map((d) => d.day));
  while (metDays.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  return { current, longest };
}
