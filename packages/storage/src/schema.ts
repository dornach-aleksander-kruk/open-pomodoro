import { ACTIVE_STATUSES, SESSION_KINDS, SESSION_STATUSES } from "@open-pomodoro/core";
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const inList = (values: readonly string[]) =>
  sql.raw(`(${values.map((v) => `'${v}'`).join(", ")})`);

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** #rrggbb, or null for the default color. */
    color: text("color"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    // Tags are looked up by name ignoring case, so names must be unique that way too.
    uniqueIndex("tags_name_unique").on(sql`${t.name} COLLATE NOCASE`),
    check("tags_name_not_empty", sql`length(trim(${t.name})) > 0`),
  ],
);

/** All times are epoch milliseconds, as in `Session` from core. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: SESSION_KINDS }).notNull(),
    status: text("status", { enum: SESSION_STATUSES }).notNull(),
    plannedMs: integer("planned_ms").notNull(),
    startedAt: integer("started_at").notNull(),
    endedAt: integer("ended_at"),
    pausedAt: integer("paused_at"),
    pausedTotalMs: integer("paused_total_ms").notNull().default(0),
    // Deleting a tag keeps its sessions in the history, just untagged.
    tagId: text("tag_id").references(() => tags.id, { onDelete: "set null" }),
    note: text("note"),
    interruptionsInternal: integer("interruptions_internal").notNull().default(0),
    interruptionsExternal: integer("interruptions_external").notNull().default(0),
  },
  (t) => [
    index("sessions_started_at_idx").on(t.startedAt),
    // At most one running or paused session: the TUI and CLI commands share one timer.
    uniqueIndex("sessions_one_active")
      .on(sql`(${t.status} IN ${inList(ACTIVE_STATUSES)})`)
      .where(sql`${t.status} IN ${inList(ACTIVE_STATUSES)}`),
    check("sessions_kind_valid", sql`${t.kind} IN ${inList(SESSION_KINDS)}`),
    check("sessions_status_valid", sql`${t.status} IN ${inList(SESSION_STATUSES)}`),
    check("sessions_planned_ms_positive", sql`${t.plannedMs} > 0`),
    check("sessions_paused_total_ms_non_negative", sql`${t.pausedTotalMs} >= 0`),
    check(
      "sessions_interruptions_non_negative",
      sql`${t.interruptionsInternal} >= 0 AND ${t.interruptionsExternal} >= 0`,
    ),
    check(
      "sessions_ended_at_matches_status",
      sql`(${t.status} IN ${inList(ACTIVE_STATUSES)}) = (${t.endedAt} IS NULL)`,
    ),
    check("sessions_ends_after_start", sql`${t.endedAt} IS NULL OR ${t.endedAt} >= ${t.startedAt}`),
  ],
);

/** User settings, one row per key. Values are JSON, validated by `parseSettings` from core. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Internal key/value state that isn't a user setting. */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export type SessionRow = typeof sessions.$inferSelect;
export type TagRow = typeof tags.$inferSelect;
