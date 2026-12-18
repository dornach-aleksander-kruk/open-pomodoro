import { Command, CommanderError } from "commander";
import {
  type ExportOptions,
  exportCommand,
  type ImportOptions,
  importCommand,
} from "./commands/backup.js";
import { registerConfigCommands } from "./commands/config.js";
import { type StatsOptions, statsCommand } from "./commands/stats.js";
import { statusCommand } from "./commands/status.js";
import { registerTimerCommands } from "./commands/timer.js";
import type { Context } from "./context.js";
import { isUserError } from "./errors.js";

export interface ProgramIO {
  /** Opens the data store; called only by commands that need it, so --help never creates a database. */
  context: () => Context;
  /** Runs the TUI (pomo with no command). */
  tui: (ctx: Context) => void | Promise<void>;
  writeOut: (text: string) => void;
  writeErr: (text: string) => void;
  version: string;
}

export function createProgram(io: ProgramIO): Command {
  let ctx: Context | undefined;
  const context = () => (ctx ??= io.context());
  const withContext =
    <A extends unknown[]>(action: (ctx: Context, ...args: A) => void | Promise<void>) =>
    (...args: A) =>
      action(context(), ...args);

  const program = new Command()
    .name("pomo")
    .description("A Pomodoro timer and logger for your terminal.")
    .version(io.version)
    .configureOutput({ writeOut: io.writeOut, writeErr: io.writeErr })
    .exitOverride()
    .action(withContext((c) => io.tui(c)));

  registerTimerCommands(program, withContext);

  program
    .command("status")
    .description("show the current session and today's progress")
    .option("--json", "print JSON, for scripts and status bars")
    .action(withContext((c, options: { json?: boolean }) => statusCommand(c, options)));

  program
    .command("stats")
    .description("show completed sessions, focus time and streaks (today by default)")
    .option("--today", "today")
    .option("--week", "this week")
    .option("--from <date>", "first day, YYYY-MM-DD")
    .option("--to <date>", "last day, YYYY-MM-DD (default: today)")
    .option("--json", "print JSON")
    .action(withContext((c, options: StatsOptions) => statsCommand(c, options)));

  program
    .command("export")
    .description("export a JSON backup or a CSV of sessions (to stdout without a file)")
    .argument("[file]", "where to write; .csv means CSV")
    .option("--json", "full backup: sessions, tags and settings (default)")
    .option("--csv", "sessions as CSV, for spreadsheets")
    .option("-f, --force", "overwrite the file if it exists")
    .action(
      withContext((c, file: string | undefined, options: ExportOptions) =>
        exportCommand(c, file, options),
      ),
    );

  program
    .command("import")
    .description("import a JSON backup, merging it with your data")
    .argument("<file>", "a backup made with pomo export --json")
    .option("--replace", "replace all your data with the backup instead of merging")
    .option("-y, --yes", "don't ask before --replace")
    .action(
      withContext((c, file: string, options: ImportOptions) => importCommand(c, file, options)),
    );

  registerConfigCommands(program, withContext);

  program.hook("postAction", () => ctx?.store.close());
  return program;
}

/** Runs pomo with the given arguments and returns the exit code. */
export async function runCli(argv: readonly string[], io: ProgramIO): Promise<number> {
  const program = createProgram(io);
  try {
    await program.parseAsync([...argv], { from: "user" });
    return 0;
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode;
    if (isUserError(error)) {
      io.writeErr(`pomo: ${error.message}\n`);
      return 1;
    }
    throw error;
  }
}
