import { z } from "zod";

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export const SettingsSchema = z.object({
  /** Length of a focus session. */
  focusMinutes: z.int().min(1).max(180).default(25),
  shortBreakMinutes: z.int().min(1).max(60).default(5),
  longBreakMinutes: z.int().min(1).max(120).default(15),
  /** A long break replaces the short one after this many completed focus sessions. */
  longBreakEvery: z.int().min(1).max(12).default(4),
  /** Completed focus sessions per day. */
  dailyGoal: z.int().min(1).max(48).default(16),
  autoStartBreaks: z.boolean().default(false),
  autoStartFocus: z.boolean().default(false),
  sound: z.boolean().default(true),
  notifications: z.boolean().default(true),
  /** Local time (HH:MM) at which a new day starts, so late-night work counts toward the previous day. */
  dayStartsAt: z.string().regex(TIME_OF_DAY, "Expected a time as HH:MM").default("04:00"),
  /** 0 = Sunday, 1 = Monday, ... 6 = Saturday. */
  weekStartsOn: z.int().min(0).max(6).default(1),
});

export type Settings = z.infer<typeof SettingsSchema>;
export type SettingKey = keyof Settings;

export const DEFAULT_SETTINGS: Settings = Object.freeze(SettingsSchema.parse({}));

export const SETTING_KEYS = Object.keys(SettingsSchema.shape) as SettingKey[];

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SettingsSchema.shape, key);
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Builds full settings from stored values. Unknown keys are dropped and
 * missing ones get defaults, so older or partial data still loads.
 */
export function parseSettings(input: unknown): Result<Settings> {
  const result = SettingsSchema.safeParse(input ?? {});
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, error: z.prettifyError(result.error) };
}

/**
 * Parses a value typed by the user (for example `pomo config set focusMinutes 50`)
 * into the type the setting expects, and validates it.
 */
export function parseSettingValue<K extends SettingKey>(key: K, raw: string): Result<Settings[K]> {
  const schema = SettingsSchema.shape[key];
  const text = raw.trim();
  let candidate: unknown = text;

  if (typeof DEFAULT_SETTINGS[key] === "number") {
    candidate = /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text;
  } else if (typeof DEFAULT_SETTINGS[key] === "boolean") {
    const lower = text.toLowerCase();
    if (["true", "on", "yes", "1"].includes(lower)) candidate = true;
    else if (["false", "off", "no", "0"].includes(lower)) candidate = false;
  }

  const result = schema.safeParse(candidate);
  if (result.success) return { ok: true, value: result.data as Settings[K] };
  const issue = result.error.issues[0]?.message ?? "Invalid value";
  return { ok: false, error: `${key}: ${issue}` };
}
