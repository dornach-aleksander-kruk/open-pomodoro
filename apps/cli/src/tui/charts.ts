import { addDays, type DayKey, type DaySummary, weekStartOf } from "@open-pomodoro/core";

/** A bar of `count` with a line where the goal is. `max` is the count that fills the width. */
export function goalBar(count: number, goal: number, max: number, width: number): string {
  const at = (n: number) => Math.round((n / max) * width);
  // Even one session out of many is visible.
  const filled = count > 0 ? Math.max(1, at(count)) : 0;
  const cells = Array.from({ length: width }, (_, i): string => (i < filled ? "█" : " "));
  cells.splice(at(goal), 0, "│");
  return cells.join("");
}

const SHADES = ["·", "░", "▒", "▓", "█"] as const;

/** Darker the closer the day came to its goal; a full block means it was met. */
export function shade({ completedFocus, goal, goalMet }: DaySummary): string {
  if (goalMet) return SHADES[4];
  if (completedFocus === 0) return SHADES[0];
  return SHADES[1 + Math.floor((completedFocus / goal) * 3)] as string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface Heatmap {
  /** Month names above the columns where each month starts, or the next one with room. */
  months: string;
  /** Seven rows, starting with the first day of the week; a column of two characters per week. */
  rows: string[];
}

/** The first day of a heatmap of `weeks` columns that ends with the current week. */
export function heatmapStart(today: DayKey, weeks: number, weekStartsOn: number): DayKey {
  return addDays(weekStartOf(today, weekStartsOn), -7 * (weeks - 1));
}

/** Lays out consecutive days, the first of which starts a week. */
export function heatmap(days: readonly DaySummary[]): Heatmap {
  const weeks = Math.ceil(days.length / 7);
  const rows = Array.from({ length: 7 }, (_, weekday) =>
    Array.from({ length: weeks }, (_, week) => {
      const day = days[week * 7 + weekday];
      return day ? shade(day) : " ";
    }).join(" "),
  );

  let months = "";
  let previous = "";
  for (let week = 0; week < weeks; week++) {
    const month = (days[week * 7] as DaySummary).day.slice(5, 7);
    const column = week * 2;
    if (month !== previous && (months === "" || column > months.length)) {
      months = months.padEnd(column) + (MONTHS[Number(month) - 1] as string);
      previous = month;
    }
  }
  return { months, rows };
}
