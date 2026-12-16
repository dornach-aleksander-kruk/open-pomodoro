import { render } from "ink";
import { createRequire } from "node:module";
import { App } from "./app.js";
import { createContext } from "./context.js";
import { runCli } from "./program.js";

const require = createRequire(import.meta.url);
const { version } = require("../package.json") as { version: string };

process.exitCode = await runCli(process.argv.slice(2), {
  version,
  context: createContext,
  tui: () => {
    render(<App />);
  },
  writeOut: (text) => process.stdout.write(text),
  writeErr: (text) => process.stderr.write(text),
});
