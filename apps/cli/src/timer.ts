import {
  abandonSession,
  dayKeyOf,
  dayRange,
  dueAt,
  elapsedMs,
  planNext,
  parseTagName,
  pauseSession,
  remainingMs,
  resumeSession,
  type Session,
  type SessionKind,
  type Settings,
  settle,
  skipBreak,
  startSession,
  type Tag,
} from "@open-pomodoro/core";
import type { Context } from "./context.js";
import { CliError } from "./errors.js";
import { formatClock, kindLabel } from "./format.js";

/**
 * The running or paused session. One whose time ran out while nothing was
 * watching (terminal closed, laptop asleep) is completed and saved first.
 */
export function refreshActive(ctx: Context): Session | undefined {
  return refresh(ctx).active;
}

function refresh(ctx: Context): { active?: Session; justCompleted?: Session } {
  const active = ctx.store.sessions.findActive();
  if (!active) return {};
  const settled = settle(active, ctx.now());
  if (settled === active) return { active };
  ctx.store.sessions.update(settled);
  return { justCompleted: settled };
}

const MINUTE = 60_000;
export const MAX_MINUTES = 600;

export interface StartOptions {
  /** Defaults to what the cycle says comes next. */
  kind?: SessionKind;
  /** Overrides the length from settings. */
  minutes?: number;
  /** A tag name; a new tag is created if there's none by that name. */
  tag?: string;
}

export interface Started {
  session: Session;
  tag: Tag | null;
  createdTag: boolean;
}

function findOrCreateTag(ctx: Context, name: string): { tag: Tag; created: boolean } {
  const parsed = parseTagName(name);
  if (!parsed.ok) throw new CliError(parsed.error);
  const existing = ctx.store.tags.findByName(parsed.value);
  if (existing) return { tag: existing, created: false };
  const tag = ctx.store.tags.insert({
    id: ctx.newId(),
    name: parsed.value,
    color: null,
    archived: false,
  });
  return { tag, created: true };
}

function describeActive(session: Session, now: number): string {
  const kind = kindLabel(session.kind).toLowerCase();
  const left = formatClock(remainingMs(session, now));
  const way = session.kind === "focus" ? "pomo abandon" : "pomo skip";
  return `A ${kind} session is already ${session.status} (${left} left). Finish it or use "${way}" first.`;
}

export function startTimer(ctx: Context, options: StartOptions = {}): Started {
  const active = refreshActive(ctx);
  if (active) throw new CliError(describeActive(active, ctx.now()));

  if (
    options.minutes !== undefined &&
    (!Number.isInteger(options.minutes) || options.minutes < 1 || options.minutes > MAX_MINUTES)
  ) {
    throw new CliError(`Minutes must be a whole number from 1 to ${MAX_MINUTES}`);
  }

  const settings = ctx.store.settings.load();
  const today = dayKeyOf(ctx.now(), settings.dayStartsAt);
  const kind = options.kind ?? planNext(todaysSessions(ctx, settings), settings, today).nextKind;
  const tagged = options.tag === undefined ? undefined : findOrCreateTag(ctx, options.tag);

  const session = startSession({
    id: ctx.newId(),
    kind,
    now: ctx.now(),
    settings,
    tagId: tagged?.tag.id ?? null,
    ...(options.minutes === undefined ? {} : { plannedMs: options.minutes * MINUTE }),
  });
  ctx.store.sessions.insert(session);
  return { session, tag: tagged?.tag ?? null, createdTag: tagged?.created ?? false };
}

export type TimerAction = "pause" | "resume" | "skip" | "abandon";

const ACTIONS: Record<TimerAction, (session: Session, now: number) => Session> = {
  pause: pauseSession,
  resume: resumeSession,
  skip: skipBreak,
  abandon: abandonSession,
};

/** Applies an action to the active session and saves it. */
export function changeTimer(ctx: Context, action: TimerAction): Session {
  const { active, justCompleted } = refresh(ctx);
  if (!active) {
    if (justCompleted) {
      throw new CliError(
        `Nothing to ${action}: the ${kindLabel(justCompleted.kind).toLowerCase()} session already finished`,
      );
    }
    throw new CliError(`Nothing to ${action}: no session is running`);
  }
  const next = ACTIONS[action](active, ctx.now());
  ctx.store.sessions.update(next);
  return next;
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
