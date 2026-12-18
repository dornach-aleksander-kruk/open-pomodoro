import type { SessionKind } from "@open-pomodoro/core";

const KIND_LABELS: Record<SessionKind, string> = {
  focus: "Focus",
  short_break: "Short break",
  long_break: "Long break",
};

export function kindLabel(kind: SessionKind): string {
  return KIND_LABELS[kind];
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A countdown as "m:ss" or "h:mm:ss". Partial seconds round up, so a fresh 25-minute timer shows 25:00. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** A length of time as "1h 05m" or "25m", rounded to whole minutes. */
export function formatMinutes(ms: number): string {
  const total = Math.round(ms / 60_000);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return hours > 0 ? `${hours}h ${pad(minutes)}m` : `${minutes}m`;
}

/** A local time of day as "09:05". */
export function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Short weekday names by number, 0 = Sunday. */
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}
