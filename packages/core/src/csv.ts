import { dayKeyOf } from "./calendar.js";
import { elapsedMs, isFinished, type Session } from "./session.js";
import type { Tag } from "./tag.js";

export const CSV_COLUMNS = [
  "id",
  "day",
  "kind",
  "status",
  "started_at",
  "ended_at",
  "planned_minutes",
  "actual_minutes",
  "paused_minutes",
  "tag",
  "note",
  "interruptions_internal",
  "interruptions_external",
] as const;

/**
 * Quotes a field per RFC 4180 when needed, and defuses values a
 * spreadsheet would run as a formula (=, +, -, @, tab, CR) by prefixing a quote.
 */
export function escapeCsvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) || safe !== safe.trim() ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local time as "YYYY-MM-DD HH:MM:SS", which spreadsheets parse as a date. */
export function formatLocalDateTime(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const minutes = (ms: number) => String(Math.round((ms / 60_000) * 100) / 100);

/** Finished sessions as CSV, oldest first, with CRLF line endings (RFC 4180). */
export function sessionsToCsv(
  sessions: readonly Session[],
  tags: readonly Tag[],
  options: { dayStartsAt: string },
): string {
  const tagNames = new Map(tags.map((t) => [t.id, t.name]));
  const rows = sessions
    .filter(isFinished)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((s) => {
      const endedAt = s.endedAt ?? s.startedAt;
      return [
        s.id,
        dayKeyOf(s.startedAt, options.dayStartsAt),
        s.kind,
        s.status,
        formatLocalDateTime(s.startedAt),
        formatLocalDateTime(endedAt),
        minutes(s.plannedMs),
        minutes(elapsedMs(s, endedAt)),
        minutes(s.pausedTotalMs),
        s.tagId === null ? "" : (tagNames.get(s.tagId) ?? ""),
        s.note ?? "",
        String(s.interruptionsInternal),
        String(s.interruptionsExternal),
      ];
    });

  return [[...CSV_COLUMNS], ...rows]
    .map((row) => row.map(escapeCsvField).join(","))
    .join("\r\n")
    .concat("\r\n");
}
