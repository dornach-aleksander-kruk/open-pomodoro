/**
 * Days are identified by local-date keys ("YYYY-MM-DD"). A day starts at
 * the `dayStartsAt` local time (e.g. "04:00"), so work after midnight
 * still counts toward the previous day.
 */
export type DayKey = string;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function parseTimeOfDay(time: string): { hours: number; minutes: number } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) throw new RangeError(`Invalid time of day: ${time}`);
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function isDayKey(value: string): value is DayKey {
  const match = DAY_KEY.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function parseDayKey(key: DayKey): [year: number, month: number, day: number] {
  if (!isDayKey(key)) throw new RangeError(`Invalid day: ${key}`);
  const [year, month, day] = key.split("-").map(Number) as [number, number, number];
  return [year, month, day];
}

function formatDayKey(year: number, month: number, day: number): DayKey {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The day a moment belongs to, in local time. */
export function dayKeyOf(timestamp: number, dayStartsAt: string): DayKey {
  const { hours, minutes } = parseTimeOfDay(dayStartsAt);
  const date = new Date(timestamp);
  const minuteOfDay = date.getHours() * 60 + date.getMinutes();
  const day =
    minuteOfDay < hours * 60 + minutes
      ? new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1)
      : date;
  return formatDayKey(day.getFullYear(), day.getMonth() + 1, day.getDate());
}

/** The moment a day starts, in epoch ms. */
export function dayStart(key: DayKey, dayStartsAt: string): number {
  const [year, month, day] = parseDayKey(key);
  const { hours, minutes } = parseTimeOfDay(dayStartsAt);
  return new Date(year, month - 1, day, hours, minutes).getTime();
}

/** [start, end) of a day in epoch ms. Not always 24 h: DST changes make days of 23 or 25 h. */
export function dayRange(key: DayKey, dayStartsAt: string): { start: number; end: number } {
  return { start: dayStart(key, dayStartsAt), end: dayStart(addDays(key, 1), dayStartsAt) };
}

export function addDays(key: DayKey, days: number): DayKey {
  const [year, month, day] = parseDayKey(key);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return formatDayKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(key: DayKey): number {
  const [year, month, day] = parseDayKey(key);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** The first day of the week containing `key`. */
export function weekStartOf(key: DayKey, weekStartsOn: number): DayKey {
  const offset = (weekdayOf(key) - weekStartsOn + 7) % 7;
  return addDays(key, -offset);
}

export function daysBetween(from: DayKey, to: DayKey): number {
  const [fy, fm, fd] = parseDayKey(from);
  const [ty, tm, td] = parseDayKey(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
}

/** Every day from `from` to `to`, both included. Empty if `to` is before `from`. */
export function eachDay(from: DayKey, to: DayKey): DayKey[] {
  const count = daysBetween(from, to) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(from, i));
}
