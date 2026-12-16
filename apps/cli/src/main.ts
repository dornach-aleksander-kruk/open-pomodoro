#!/usr/bin/env node
import { hideSqliteWarning } from "./warnings.js";

hideSqliteWarning();
// Loaded only now, so the warning filter is in place before node:sqlite is.
await import("./cli.js");
