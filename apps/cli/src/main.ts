#!/usr/bin/env node
import { unsupportedNodeMessage } from "./node-version.js";
import { hideSqliteWarning } from "./warnings.js";

const problem = unsupportedNodeMessage(process.versions.node);
if (problem) {
  process.stderr.write(`pomo: ${problem}\n`);
  process.exitCode = 1;
} else {
  hideSqliteWarning();
  // Loaded only now, so that an old Node doesn't get as far as node:sqlite, and
  // the warning filter is in place before it.
  await import("./cli.js");
}
