import { z } from "zod";
import {
  FINISHED_STATUSES,
  isFinished,
  MAX_NOTE_LENGTH,
  type Session,
  SESSION_KINDS,
} from "./session.js";
import { type Result, type Settings, SettingsSchema } from "./settings.js";
import { type Tag, TagSchema } from "./tag.js";

export const BACKUP_FORMAT = "open-pomodoro-backup";
export const BACKUP_SCHEMA_VERSION = 1;

const timestamp = z.iso.datetime({ offset: true });
const count = z.int().min(0);

const BackupSessionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(SESSION_KINDS),
  // Only finished sessions are backed up; an active timer is not restorable.
  status: z.enum(FINISHED_STATUSES),
  plannedMs: z.int().positive(),
  startedAt: timestamp,
  endedAt: timestamp,
  pausedTotalMs: count,
  tagId: z.string().min(1).nullable(),
  note: z.string().max(MAX_NOTE_LENGTH).nullable(),
  interruptionsInternal: count,
  interruptionsExternal: count,
});

const BackupSchema = z
  .object({
    format: z.literal(BACKUP_FORMAT),
    schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
    exportedAt: timestamp,
    settings: SettingsSchema,
    tags: z.array(TagSchema),
    sessions: z.array(BackupSessionSchema),
  })
  .superRefine((backup, ctx) => {
    const tagIds = new Set<string>();
    backup.tags.forEach((tag, i) => {
      if (tagIds.has(tag.id)) {
        ctx.addIssue({ code: "custom", path: ["tags", i, "id"], message: "Duplicate tag id" });
      }
      tagIds.add(tag.id);
    });

    const sessionIds = new Set<string>();
    backup.sessions.forEach((session, i) => {
      const path = ["sessions", i];
      if (sessionIds.has(session.id)) {
        ctx.addIssue({ code: "custom", path: [...path, "id"], message: "Duplicate session id" });
      }
      sessionIds.add(session.id);
      if (session.tagId !== null && !tagIds.has(session.tagId)) {
        ctx.addIssue({ code: "custom", path: [...path, "tagId"], message: "Unknown tag" });
      }
      const duration = Date.parse(session.endedAt) - Date.parse(session.startedAt);
      if (duration < 0) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "endedAt"],
          message: "Ends before it starts",
        });
      } else if (session.pausedTotalMs > duration) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "pausedTotalMs"],
          message: "Paused longer than the session lasted",
        });
      }
    });
  });

export type BackupFile = z.input<typeof BackupSchema>;

export interface BackupData {
  settings: Settings;
  tags: Tag[];
  /** Finished sessions only. */
  sessions: Session[];
}

/** Builds the JSON backup document. Active sessions are left out. */
export function createBackup(data: BackupData, now: number): BackupFile {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    settings: data.settings,
    tags: data.tags,
    sessions: data.sessions
      .filter(isFinished)
      .sort((a, b) => a.startedAt - b.startedAt)
      .map((s) => ({
        id: s.id,
        kind: s.kind,
        status: s.status as (typeof FINISHED_STATUSES)[number],
        plannedMs: s.plannedMs,
        startedAt: new Date(s.startedAt).toISOString(),
        endedAt: new Date(s.endedAt ?? s.startedAt).toISOString(),
        pausedTotalMs: s.pausedTotalMs,
        tagId: s.tagId,
        note: s.note,
        interruptionsInternal: s.interruptionsInternal,
        interruptionsExternal: s.interruptionsExternal,
      })),
  };
}

export function serializeBackup(data: BackupData, now: number): string {
  return `${JSON.stringify(createBackup(data, now), null, 2)}\n`;
}

const MAX_REPORTED_ISSUES = 5;

/** Parses and fully validates a backup file before anything is imported. */
export function parseBackup(text: string): Result<BackupData> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file is not valid JSON" };
  }

  if (
    typeof json !== "object" ||
    json === null ||
    (json as { format?: unknown }).format !== BACKUP_FORMAT
  ) {
    return { ok: false, error: "This is not an open-pomodoro backup file" };
  }
  const version = (json as { schemaVersion?: unknown }).schemaVersion;
  if (typeof version === "number" && version > BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `The backup uses format version ${version}, but this version of open-pomodoro reads up to ${BACKUP_SCHEMA_VERSION}. Update open-pomodoro and try again.`,
    };
  }

  const result = BackupSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues;
    const lines = issues
      .slice(0, MAX_REPORTED_ISSUES)
      .map((issue) => `- ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    if (issues.length > MAX_REPORTED_ISSUES) {
      lines.push(`- ...and ${issues.length - MAX_REPORTED_ISSUES} more`);
    }
    return { ok: false, error: `The backup file is invalid:\n${lines.join("\n")}` };
  }

  const backup = result.data;
  return {
    ok: true,
    value: {
      settings: backup.settings,
      tags: backup.tags,
      sessions: backup.sessions.map((s) => ({
        ...s,
        startedAt: Date.parse(s.startedAt),
        endedAt: Date.parse(s.endedAt),
        pausedAt: null,
      })),
    },
  };
}
