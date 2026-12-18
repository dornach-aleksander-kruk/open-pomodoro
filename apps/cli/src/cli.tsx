import { render } from "ink";
import { createRequire } from "node:module";
import { createSystemAlert } from "./alerts.js";
import { statusCommand } from "./commands/status.js";
import { type Context, createContext } from "./context.js";
import { CliError } from "./errors.js";
import { runCli } from "./program.js";
import { App } from "./tui/app.js";
import { TimerModel } from "./tui/model.js";

const require = createRequire(import.meta.url);
const { version } = require("../package.json") as { version: string };

let usedTui = false;

async function runTui(ctx: Context): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new CliError('The timer needs a terminal. In scripts, use "pomo status" or "pomo start"');
  }
  usedTui = true;
  const model = new TimerModel(ctx, createSystemAlert());
  // Ink guesses that a terminal in CI isn't interactive; the check above already knows.
  const app = render(<App model={model} />, { alternateScreen: true, interactive: true });
  await app.waitUntilExit();
  if (ctx.store.sessions.findActive()) statusCommand(ctx, {});
}

process.exitCode = await runCli(process.argv.slice(2), {
  version,
  context: createContext,
  tui: runTui,
  writeOut: (text) => process.stdout.write(text),
  writeErr: (text) => process.stderr.write(text),
});
// A notification or the chime may still be open; don't keep the user waiting for it.
if (usedTui) process.exit();
