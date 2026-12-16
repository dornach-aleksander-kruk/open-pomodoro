import { elapsedMs, remainingMs, type SessionKind } from "@open-pomodoro/core";
import { type Command, InvalidArgumentError, Option } from "commander";
import type { Context } from "../context.js";
import { formatClock, formatMinutes, kindLabel } from "../format.js";
import { changeTimer, getStatus, startTimer, type TimerAction } from "../timer.js";

const KIND_NAMES: Record<string, SessionKind> = {
  focus: "focus",
  short: "short_break",
  long: "long_break",
};

function parseMinutes(value: string): number {
  if (!/^\d+$/.test(value.trim())) throw new InvalidArgumentError("Expected a whole number.");
  return Number(value);
}

export function startCommand(
  ctx: Context,
  options: { kind?: string; minutes?: number; tag?: string },
): void {
  const { session, tag, createdTag } = startTimer(ctx, {
    ...(options.kind === undefined ? {} : { kind: KIND_NAMES[options.kind] as SessionKind }),
    ...(options.minutes === undefined ? {} : { minutes: options.minutes }),
    ...(options.tag === undefined ? {} : { tag: options.tag }),
  });
  const parts = [`${kindLabel(session.kind)} started`, formatClock(session.plannedMs)];
  if (tag) parts.push(createdTag ? `${tag.name} (new tag)` : tag.name);
  ctx.print(parts.join(" · "));
}

export function timerActionCommand(ctx: Context, action: TimerAction): void {
  const session = changeTimer(ctx, action);
  const now = ctx.now();
  const kind = kindLabel(session.kind);
  switch (action) {
    case "pause":
    case "resume":
      ctx.print(
        `${kind} ${action === "pause" ? "paused" : "resumed"} · ${formatClock(remainingMs(session, now))} left`,
      );
      return;
    case "skip":
      ctx.print(`${kind} skipped · next: ${kindLabel(getStatus(ctx).next.kind).toLowerCase()}`);
      return;
    case "abandon":
      ctx.print(
        `${kind} abandoned after ${formatMinutes(elapsedMs(session, now))}. It doesn't count toward today's goal.`,
      );
      return;
  }
}

export function registerTimerCommands(
  program: Command,
  withContext: <A extends unknown[]>(
    action: (ctx: Context, ...args: A) => void,
  ) => (...args: A) => void,
): void {
  program
    .command("start")
    .description("start the next session: focus, or the break that's due")
    .addOption(
      new Option("-k, --kind <kind>", "start this kind instead").choices(Object.keys(KIND_NAMES)),
    )
    .option("-m, --minutes <minutes>", "length in minutes instead of the setting", parseMinutes)
    .option("-t, --tag <name>", "tag the session; a new tag is created if needed")
    .action(withContext(startCommand));

  const actions: [TimerAction, string][] = [
    ["pause", "pause the running session"],
    ["resume", "resume the paused session"],
    ["skip", "end a break early"],
    ["abandon", "stop a focus session early; it won't count toward the goal"],
  ];
  for (const [action, description] of actions) {
    program
      .command(action)
      .description(description)
      .action(withContext((ctx) => timerActionCommand(ctx, action)));
  }
}
