import {
  DEFAULT_SETTINGS,
  isSettingKey,
  parseSettingValue,
  SETTING_KEYS,
  type SettingKey,
} from "@open-pomodoro/core";
import type { Command } from "commander";
import type { Context } from "../context.js";
import { CliError } from "../errors.js";

function settingKey(key: string): SettingKey {
  if (isSettingKey(key)) return key;
  throw new CliError(`Unknown setting ${key}. Settings: ${SETTING_KEYS.join(", ")}`);
}

export function configGetCommand(
  ctx: Context,
  key: string | undefined,
  options: { json?: boolean },
): void {
  const settings = ctx.store.settings.load();
  if (key !== undefined) {
    const value = settings[settingKey(key)];
    ctx.print(options.json ? JSON.stringify(value) : String(value));
    return;
  }
  if (options.json) {
    ctx.print(JSON.stringify(settings));
    return;
  }
  const width = Math.max(...SETTING_KEYS.map((k) => k.length));
  ctx.print(
    SETTING_KEYS.map((k) => {
      const value = settings[k];
      const note =
        value === DEFAULT_SETTINGS[k] ? "" : `  (default: ${String(DEFAULT_SETTINGS[k])})`;
      return `${k.padEnd(width)}  ${String(value)}${note}`;
    }).join("\n"),
  );
}

export function configSetCommand(ctx: Context, key: string, raw: string): void {
  const name = settingKey(key);
  const parsed = parseSettingValue(name, raw);
  if (!parsed.ok) throw new CliError(parsed.error);
  ctx.store.settings.set(name, parsed.value);
  ctx.print(`${name} = ${String(parsed.value)}`);
}

export function configResetCommand(ctx: Context, key: string | undefined): void {
  if (key === undefined) {
    ctx.store.settings.reset();
    ctx.print("All settings are back to their defaults");
    return;
  }
  const name = settingKey(key);
  ctx.store.settings.reset(name);
  ctx.print(`${name} = ${String(DEFAULT_SETTINGS[name])} (default)`);
}

export function registerConfigCommands(
  program: Command,
  withContext: <A extends unknown[]>(
    action: (ctx: Context, ...args: A) => void,
  ) => (...args: A) => void,
): void {
  const config = program.command("config").description("show or change settings");
  config
    .command("get")
    .description("show one setting, or all of them")
    .argument("[key]", "setting name")
    .option("--json", "print JSON")
    .action(withContext(configGetCommand));
  config
    .command("set")
    .description("change a setting, e.g. pomo config set focusMinutes 50")
    .argument("<key>", "setting name")
    .argument("<value>", "new value")
    .action(withContext(configSetCommand));
  config
    .command("reset")
    .description("go back to the default for one setting, or all of them")
    .argument("[key]", "setting name")
    .action(withContext(configResetCommand));
}
