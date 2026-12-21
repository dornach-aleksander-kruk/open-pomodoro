import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    /** The folder npm installed the package into, with node_modules inside. */
    installDir: string;
  }
}

const CLI_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

/** pnpm and npm are .cmd scripts on Windows, which only a shell can start. */
const run = (command: string, args: string[], cwd: string) =>
  execFileSync(command, args, { cwd, stdio: "pipe", shell: process.platform === "win32" });

/**
 * Packs the CLI the way `pnpm publish` does, prepack included, and installs the
 * tarball with npm into an empty folder, the way a user would.
 */
export default function setup(project: TestProject) {
  const root = mkdtempSync(join(tmpdir(), "pomo-package-"));
  const packDir = join(root, "pack");
  const installDir = join(root, "install");
  run("pnpm", ["pack", "--pack-destination", packDir], CLI_DIR);
  const [tarball] = readdirSync(packDir).filter((name) => name.endsWith(".tgz"));
  if (!tarball) throw new Error(`pnpm pack made no tarball in ${packDir}`);
  run(
    "npm",
    [
      "install",
      "--prefix",
      installDir,
      "--no-audit",
      "--no-fund",
      "--no-package-lock",
      join(packDir, tarball),
    ],
    root,
  );
  project.provide("installDir", installDir);
  return () => rmSync(root, { recursive: true, force: true });
}
