#!/usr/bin/env node
import { Command } from "commander";
import { render } from "ink";
import { createRequire } from "node:module";
import { App } from "./app.js";

const require = createRequire(import.meta.url);
const { version } = require("../package.json") as { version: string };

const program = new Command()
  .name("pomo")
  .description("A Pomodoro timer and logger for your terminal.")
  .version(version)
  .action(() => {
    render(<App />);
  });

await program.parseAsync();
