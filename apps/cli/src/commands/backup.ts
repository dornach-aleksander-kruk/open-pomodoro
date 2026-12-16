import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { parseBackup, serializeBackup, sessionsToCsv } from "@open-pomodoro/core";
import { importBackup, readBackupData } from "@open-pomodoro/storage";
import type { Context } from "../context.js";
import { CliError } from "../errors.js";
import { refreshActive } from "../timer.js";

export const LAST_BACKUP_KEY = "lastBackupAt";

export interface ExportOptions {
  json?: boolean;
  csv?: boolean;
  force?: boolean;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function exportFormat(file: string | undefined, options: ExportOptions): "json" | "csv" {
  if (options.json && options.csv) throw new CliError("Use either --json or --csv, not both");
  if (options.csv) return "csv";
  if (options.json) return "json";
  return file !== undefined && extname(file).toLowerCase() === ".csv" ? "csv" : "json";
}

/** Writes a JSON backup or a CSV of sessions to a file, or to stdout without one. */
export function exportCommand(
  ctx: Context,
  file: string | undefined,
  options: ExportOptions,
): void {
  refreshActive(ctx);
  const format = exportFormat(file, options);
  const data = readBackupData(ctx.store.db);
  const text =
    format === "json"
      ? serializeBackup(data, ctx.now())
      : sessionsToCsv(data.sessions, data.tags, { dayStartsAt: data.settings.dayStartsAt });

  if (file === undefined || file === "-") {
    ctx.print(text.replace(/\r?\n$/, ""));
    return;
  }
  if (existsSync(file) && !options.force) {
    throw new CliError(`${file} already exists. Add --force to overwrite it.`);
  }
  writeFileSync(file, text);
  if (format === "json") ctx.store.meta.set(LAST_BACKUP_KEY, String(ctx.now()));
  const what =
    format === "json"
      ? `${plural(data.sessions.length, "session")}, ${plural(data.tags.length, "tag")} and settings`
      : plural(data.sessions.length, "session");
  ctx.print(`Exported ${what} to ${file}`);
}

export interface ImportOptions {
  replace?: boolean;
  yes?: boolean;
}

function readText(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new CliError(code === "ENOENT" ? `${file} doesn't exist` : `Can't read ${file}: ${code}`);
  }
}

export async function importCommand(
  ctx: Context,
  file: string,
  options: ImportOptions,
): Promise<void> {
  const parsed = parseBackup(readText(file));
  if (!parsed.ok) throw new CliError(parsed.error);
  const backup = parsed.value;

  if (options.replace && !options.yes) {
    const active = refreshActive(ctx);
    const warning =
      "This deletes all your sessions, tags and settings and puts the backup in their place" +
      (active ? ", including the session that is running now." : ".");
    if (!ctx.interactive) {
      throw new CliError(`${warning} Add --yes to confirm.`);
    }
    if (!(await ctx.confirm(`${warning} Continue?`))) {
      ctx.print("Import cancelled; nothing was changed.");
      return;
    }
  }

  const summary = importBackup(ctx.store.db, backup, options.replace ? "replace" : "merge");
  if (options.replace) {
    ctx.print(
      `Replaced all data with ${file}: ${plural(summary.sessionsAdded, "session")}, ${plural(summary.tagsAdded, "tag")} and settings.`,
    );
    return;
  }
  const lines = [
    `Imported ${file}:`,
    `  sessions: ${summary.sessionsAdded} added, ${summary.sessionsUpdated} updated`,
    `  tags: ${summary.tagsAdded} added, ${summary.tagsUpdated} updated` +
      (summary.tagsMatchedByName > 0
        ? `, ${summary.tagsMatchedByName} merged into tags with the same name`
        : ""),
    "  settings: kept yours (use --replace to restore the backup's)",
  ];
  ctx.print(lines.join("\n"));
}
