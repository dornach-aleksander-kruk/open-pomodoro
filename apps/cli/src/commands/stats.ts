import {
  addDays,
  type DayKey,
  dayKeyOf,
  type DaySummary,
  isDayKey,
  weekdayOf,
  weekStartOf,
} from "@open-pomodoro/core";
import type { Context } from "../context.js";
import { CliError } from "../errors.js";
import { formatMinutes, formatPercent, WEEKDAYS } from "../format.js";
import { collectStats, currentStreak } from "../stats.js";
import { refreshActive } from "../timer.js";

export interface StatsOptions {
  today?: boolean;
  week?: boolean;
  from?: string;
  to?: string;
  json?: boolean;
}

function resolveRange(options: StatsOptions, today: DayKey, weekStartsOn: number) {
  const picked = [options.today, options.week, options.from ?? options.to].filter(Boolean);
  if (picked.length > 1) throw new CliError("Use only one of --today, --week or --from/--to");

  if (options.week) {
    const from = weekStartOf(today, weekStartsOn);
    return { from, to: addDays(from, 6) };
  }
  if (options.from === undefined && options.to === undefined) return { from: today, to: today };

  if (options.from === undefined) throw new CliError("--to needs --from");
  const to = options.to ?? today;
  for (const day of [options.from, to]) {
    if (!isDayKey(day)) throw new CliError(`Invalid date ${day}: expected YYYY-MM-DD`);
  }
  if (to < options.from) throw new CliError("--from must not be after --to");
  return { from: options.from, to };
}

export function statsCommand(ctx: Context, options: StatsOptions): void {
  refreshActive(ctx);
  const settings = ctx.store.settings.load();
  const today = dayKeyOf(ctx.now(), settings.dayStartsAt);
  const { from, to } = resolveRange(options, today, settings.weekStartsOn);

  const { days, summary, tags } = collectStats(ctx, { from, to });
  const streak = currentStreak(ctx);

  if (options.json) {
    ctx.print(
      JSON.stringify({
        from,
        to,
        summary: { ...summary, bestDay: summary.bestDay?.day ?? null },
        days,
        tags,
        streak,
      }),
    );
    return;
  }

  const title = from === to ? `Stats for ${from}` : `Stats for ${from} – ${to}`;
  const lines = [title, ""];
  const attempted = summary.completedFocus + summary.abandonedFocus;
  lines.push(
    `Focus sessions: ${summary.completedFocus} completed, ${summary.abandonedFocus} abandoned` +
      (summary.completionRate === null
        ? ""
        : ` (${formatPercent(summary.completionRate)} completed)`),
    `Focus time: ${formatMinutes(summary.focusMs)} · breaks: ${formatMinutes(summary.breakMs)}`,
  );
  if (days.length === 1) {
    const day = days[0] as DaySummary;
    lines.push(`Goal: ${day.completedFocus}/${day.goal}${day.goalMet ? " ✓" : ""}`);
  } else {
    lines.push(
      `Goal met on ${summary.daysGoalMet} of ${summary.days} days · ${summary.averagePerDay.toFixed(1)} per day`,
    );
  }
  if (attempted > 0) {
    lines.push(
      `Interruptions: ${summary.interruptionsInternal} internal, ${summary.interruptionsExternal} external`,
    );
  }
  lines.push(`Streak: ${streak.current} days (longest ${streak.longest})`);

  if (days.length > 1) {
    lines.push("", "Day             Done");
    for (const day of days) {
      const label = `${WEEKDAYS[weekdayOf(day.day)]} ${day.day}`;
      lines.push(
        `${label}  ${`${day.completedFocus}/${day.goal}`.padStart(5)}${day.goalMet ? " ✓" : ""}`,
      );
    }
  }

  if (tags.length > 0) {
    lines.push("", "Tags");
    const width = Math.max(...tags.map((t) => (t.tag ?? "(no tag)").length));
    for (const t of tags) {
      lines.push(
        `  ${(t.tag ?? "(no tag)").padEnd(width)}  ${String(t.completedFocus).padStart(3)} · ${formatMinutes(t.focusMs)}`,
      );
    }
  }

  ctx.print(lines.join("\n"));
}
