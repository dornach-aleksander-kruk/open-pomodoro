CREATE TABLE `meta` (
	`key` text PRIMARY KEY,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`planned_ms` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`paused_at` integer,
	`paused_total_ms` integer DEFAULT 0 NOT NULL,
	`tag_id` text,
	`note` text,
	`interruptions_internal` integer DEFAULT 0 NOT NULL,
	`interruptions_external` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `fk_sessions_tag_id_tags_id_fk` FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON DELETE SET NULL,
	CONSTRAINT "sessions_kind_valid" CHECK("kind" IN ('focus', 'short_break', 'long_break')),
	CONSTRAINT "sessions_status_valid" CHECK("status" IN ('running', 'paused', 'completed', 'abandoned', 'skipped')),
	CONSTRAINT "sessions_planned_ms_positive" CHECK("planned_ms" > 0),
	CONSTRAINT "sessions_paused_total_ms_non_negative" CHECK("paused_total_ms" >= 0),
	CONSTRAINT "sessions_interruptions_non_negative" CHECK("interruptions_internal" >= 0 AND "interruptions_external" >= 0),
	CONSTRAINT "sessions_ended_at_matches_status" CHECK(("status" IN ('running', 'paused')) = ("ended_at" IS NULL)),
	CONSTRAINT "sessions_ends_after_start" CHECK("ended_at" IS NULL OR "ended_at" >= "started_at")
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`color` text,
	`archived` integer DEFAULT false NOT NULL,
	CONSTRAINT "tags_name_not_empty" CHECK(length(trim("name")) > 0)
);
--> statement-breakpoint
CREATE INDEX `sessions_started_at_idx` ON `sessions` (`started_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_one_active` ON `sessions` (("status" IN ('running', 'paused'))) WHERE "sessions"."status" IN ('running', 'paused');--> statement-breakpoint
CREATE UNIQUE INDEX `tags_name_unique` ON `tags` ("name" COLLATE NOCASE);