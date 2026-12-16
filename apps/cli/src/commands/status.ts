import type { Context } from "../context.js";
import { formatClock, kindLabel } from "../format.js";
import { getStatus, type Status } from "../timer.js";

/** One line for status bars (polybar, waybar, tmux) and a summary line. */
export function formatStatus(status: Status): string {
  const goal = `Today: ${status.today.completedFocus}/${status.today.goal}`;
  const { session } = status;
  if (!session) return `Idle · next: ${kindLabel(status.next.kind).toLowerCase()}\n${goal}`;

  const parts = [kindLabel(session.kind), `${formatClock(session.remainingMs)} left`];
  if (status.state === "paused") parts.splice(1, 0, "paused");
  if (session.tag) parts.push(session.tag);
  return `${parts.join(" · ")}\n${goal}`;
}

/** The JSON shape is a public interface for scripts: only add fields, never rename. */
export function statusJson(status: Status): object {
  const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
  return {
    state: status.state,
    kind: status.session?.kind ?? null,
    remaining: status.session ? formatClock(status.session.remainingMs) : null,
    remainingMs: status.session?.remainingMs ?? null,
    elapsedMs: status.session?.elapsedMs ?? null,
    plannedMs: status.session?.plannedMs ?? null,
    startedAt: iso(status.session?.startedAt ?? null),
    endsAt: iso(status.session?.endsAt ?? null),
    tag: status.session?.tag ?? null,
    note: status.session?.note ?? null,
    today: status.today,
    next: status.next,
  };
}

export function statusCommand(ctx: Context, options: { json?: boolean }): void {
  const status = getStatus(ctx);
  ctx.print(options.json ? JSON.stringify(statusJson(status)) : formatStatus(status));
}
