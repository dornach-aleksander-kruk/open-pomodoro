import {
  dayKeyOf,
  dayRange,
  dueAt,
  elapsedMs,
  planNext,
  remainingMs,
  type Session,
  type SessionKind,
  type Settings,
  settle,
} from "@open-pomodoro/core";
import type { Context } from "./context.js";

/**
 * The running or paused session. One whose time ran out while nothing was
 * watching (terminal closed, laptop asleep) is completed and saved first.
 */
export function refreshActive(ctx: Context): Session | undefined {
  const active = ctx.store.sessions.findActive();
  if (!active) return undefined;
  const settled = settle(active, ctx.now());
  if (settled === active) return active;
  ctx.store.sessions.update(settled);
  return undefined;
}

/** Today's sessions, where today starts at `dayStartsAt`. */
export function todaysSessions(ctx: Context, settings: Settings): Session[] {
  const today = dayKeyOf(ctx.now(), settings.dayStartsAt);
  const { start, end } = dayRange(today, settings.dayStartsAt);
  return ctx.store.sessions.listBetween(start, end);
}

export interface Status {
  state: "idle" | "running" | "paused";
  session: {
    id: string;
    kind: SessionKind;
    plannedMs: number;
    elapsedMs: number;
    remainingMs: number;
    startedAt: number;
    /** When it ends if not paused again; null while paused. */
    endsAt: number | null;
    tag: string | null;
    note: string | null;
  } | null;
  today: { day: string; completedFocus: number; goal: number };
  next: { kind: SessionKind; untilLongBreak: number };
}

export function getStatus(ctx: Context): Status {
  const active = refreshActive(ctx);
  const settings = ctx.store.settings.load();
  const now = ctx.now();
  const today = dayKeyOf(now, settings.dayStartsAt);
  const sessions = todaysSessions(ctx, settings);
  const plan = planNext(sessions, settings, today);
  const completedFocus = sessions.filter(
    (s) => s.kind === "focus" && s.status === "completed",
  ).length;

  return {
    state: active ? (active.status as "running" | "paused") : "idle",
    session: active
      ? {
          id: active.id,
          kind: active.kind,
          plannedMs: active.plannedMs,
          elapsedMs: elapsedMs(active, now),
          remainingMs: remainingMs(active, now),
          startedAt: active.startedAt,
          endsAt: active.status === "running" ? dueAt(active) : null,
          tag: active.tagId === null ? null : (ctx.store.tags.findById(active.tagId)?.name ?? null),
          note: active.note,
        }
      : null,
    today: { day: today, completedFocus, goal: settings.dailyGoal },
    next: { kind: plan.nextKind, untilLongBreak: plan.untilLongBreak },
  };
}
