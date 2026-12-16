import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { openStore, type Store } from "@open-pomodoro/storage";

/** Everything a command needs from the outside world, so tests can replace it. */
export interface Context {
  store: Store;
  now(): number;
  newId(): string;
  /** Writes a line to stdout. */
  print(text: string): void;
  /** Asks a yes/no question; only called when `interactive` is true. */
  confirm(question: string): Promise<boolean>;
  /** Whether a person can answer questions (stdin is a terminal). */
  interactive: boolean;
}

/**
 * The built binary ships migrations in dist/migrations, next to main.mjs.
 * When run from source, storage finds its own.
 */
export function bundledMigrationsFolder(moduleUrl: string = import.meta.url): string | undefined {
  const folder = fileURLToPath(new URL("./migrations", moduleUrl));
  return existsSync(folder) ? folder : undefined;
}

/* v8 ignore start -- the real terminal and data folder; covered by e2e tests */
function openStoreForCli(): Store {
  const migrationsFolder = bundledMigrationsFolder();
  return openStore(migrationsFolder ? { migrationsFolder } : {});
}

export function createContext(): Context {
  return {
    store: openStoreForCli(),
    now: () => Date.now(),
    newId: () => randomUUID(),
    print: (text) => process.stdout.write(`${text}\n`),
    interactive: process.stdin.isTTY === true,
    async confirm(question) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const answer = await rl.question(`${question} [y/N] `);
        return /^y(es)?$/i.test(answer.trim());
      } finally {
        rl.close();
      }
    },
  };
}
/* v8 ignore stop */
