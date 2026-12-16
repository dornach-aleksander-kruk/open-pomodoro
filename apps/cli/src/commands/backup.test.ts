import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_SETTINGS, startSession } from "@open-pomodoro/core";
import { afterEach, describe, expect, it } from "vitest";
import { finished, MINUTE, run, T0, type TestContext, useTestContext } from "../test-helpers.js";
import { LAST_BACKUP_KEY } from "./backup.js";

function useTempDir() {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    const dir = mkdtempSync(join(tmpdir(), "pomo-cli-"));
    dirs.push(dir);
    return dir;
  };
}

function seed(ctx: TestContext) {
  ctx.store.settings.set("dailyGoal", 8);
  ctx.store.tags.insert({ id: "w", name: "writing", color: null, archived: false });
  ctx.store.sessions.insert(finished("a", T0 - 60 * MINUTE, { tagId: "w", note: "=SUM(A1)" }));
  ctx.store.sessions.insert(finished("b", T0 - 30 * MINUTE));
}

describe("pomo export", () => {
  const testContext = useTestContext();
  const tempDir = useTempDir();

  it("writes a JSON backup and remembers when", async () => {
    const ctx = testContext();
    seed(ctx);
    const file = join(tempDir(), "backup.json");

    expect(await run(ctx, "export", file)).toEqual({
      code: 0,
      out: `Exported 2 sessions, 1 tag and settings to ${file}\n`,
      err: "",
    });
    const backup = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    expect(backup).toMatchObject({ format: "open-pomodoro-backup", settings: { dailyGoal: 8 } });
    expect(ctx.store.meta.get(LAST_BACKUP_KEY)).toBe(String(T0));
  });

  it("leaves out the running session", async () => {
    const ctx = testContext();
    ctx.store.sessions.insert(
      startSession({ id: "run", kind: "focus", now: T0, settings: DEFAULT_SETTINGS }),
    );
    const out = (await run(ctx, "export", "--json")).out;
    expect(JSON.parse(out)).toMatchObject({ sessions: [] });
  });

  it("writes CSV for a .csv file, defusing formulas", async () => {
    const ctx = testContext();
    seed(ctx);
    const file = join(tempDir(), "sessions.CSV");
    expect((await run(ctx, "export", file)).out).toBe(`Exported 2 sessions to ${file}\n`);
    const csv = readFileSync(file, "utf8");
    expect(csv.split("\r\n")[0]).toMatch(/^id,day,kind,status,/);
    expect(csv).toContain("writing,'=SUM(A1)");
    expect(ctx.store.meta.get(LAST_BACKUP_KEY)).toBeUndefined();
  });

  it("follows --csv and --json over the extension", async () => {
    const ctx = testContext();
    seed(ctx);
    const dir = tempDir();
    await run(ctx, "export", "--csv", join(dir, "a.json"));
    expect(readFileSync(join(dir, "a.json"), "utf8")).toMatch(/^id,day/);
    await run(ctx, "export", "--json", join(dir, "b.csv"));
    expect(readFileSync(join(dir, "b.csv"), "utf8")).toMatch(/^\{/);
  });

  it("prints to stdout without a file or with -", async () => {
    const ctx = testContext();
    seed(ctx);
    expect((await run(ctx, "export", "--csv")).out).toMatch(/^id,day,.*\r\n.*\r\nb,.*\n$/s);
    expect(JSON.parse((await run(ctx, "export", "-")).out)).toMatchObject({ schemaVersion: 1 });
  });

  it("refuses to overwrite a file unless --force is given", async () => {
    const ctx = testContext();
    const file = join(tempDir(), "backup.json");
    writeFileSync(file, "keep me");

    expect(await run(ctx, "export", file)).toMatchObject({
      code: 1,
      err: `pomo: ${file} already exists. Add --force to overwrite it.\n`,
    });
    expect(readFileSync(file, "utf8")).toBe("keep me");

    expect((await run(ctx, "export", file, "--force")).code).toBe(0);
    expect(readFileSync(file, "utf8")).toMatch(/^\{/);
  });

  it("rejects --json together with --csv", async () => {
    expect((await run(testContext(), "export", "--json", "--csv")).err).toBe(
      "pomo: Use either --json or --csv, not both\n",
    );
  });
});

describe("pomo import", () => {
  const testContext = useTestContext();
  const tempDir = useTempDir();

  async function backupFile(fill: (ctx: TestContext) => void): Promise<string> {
    const source = testContext();
    fill(source);
    const file = join(tempDir(), "backup.json");
    await run(source, "export", file);
    return file;
  }

  it("merges a backup, keeping local settings", async () => {
    const file = await backupFile(seed);
    const ctx = testContext();
    ctx.store.tags.insert({ id: "mine", name: "Writing", color: null, archived: false });
    ctx.store.sessions.insert(finished("b", T0 - 30 * MINUTE, { note: "old" }));

    expect(await run(ctx, "import", file)).toEqual({
      code: 0,
      err: "",
      out: [
        `Imported ${file}:`,
        "  sessions: 1 added, 1 updated",
        "  tags: 0 added, 0 updated, 1 merged into tags with the same name",
        "  settings: kept yours (use --replace to restore the backup's)",
        "",
      ].join("\n"),
    });
    expect(ctx.store.sessions.findById("a")?.tagId).toBe("mine");
    expect(ctx.store.settings.load().dailyGoal).toBe(16);
  });

  it("reports added tags without a merge note", async () => {
    const file = await backupFile(seed);
    const out = (await run(testContext(), "import", file)).out;
    expect(out).toContain("  tags: 1 added, 0 updated\n");
  });

  it("replaces all data with --replace --yes", async () => {
    const file = await backupFile(seed);
    const ctx = testContext();
    ctx.store.sessions.insert(finished("mine", T0 - 5 * 60 * MINUTE));

    expect((await run(ctx, "import", file, "--replace", "--yes")).out).toBe(
      `Replaced all data with ${file}: 2 sessions, 1 tag and settings.\n`,
    );
    expect(ctx.store.sessions.listAll().map((s) => s.id)).toEqual(["a", "b"]);
    expect(ctx.store.settings.load().dailyGoal).toBe(8);
  });

  it("asks before --replace in a terminal, mentioning the running session", async () => {
    const file = await backupFile(seed);
    const ctx = testContext({ interactive: true });
    ctx.store.sessions.insert(
      startSession({ id: "run", kind: "focus", now: T0, settings: DEFAULT_SETTINGS }),
    );
    ctx.answers.push(true);

    expect((await run(ctx, "import", file, "--replace")).code).toBe(0);
    expect(ctx.questions).toEqual([
      "This deletes all your sessions, tags and settings and puts the backup in their place, including the session that is running now. Continue?",
    ]);
    expect(ctx.store.sessions.findActive()).toBeUndefined();
  });

  it("changes nothing when the answer is no", async () => {
    const file = await backupFile(seed);
    const ctx = testContext({ interactive: true });
    ctx.store.sessions.insert(finished("mine", T0 - 5 * 60 * MINUTE));
    ctx.answers.push(false);

    expect((await run(ctx, "import", file, "--replace")).out).toBe(
      "Import cancelled; nothing was changed.\n",
    );
    expect(ctx.questions[0]).toMatch(/in their place\. Continue\?$/);
    expect(ctx.store.sessions.listAll().map((s) => s.id)).toEqual(["mine"]);
  });

  it("needs --yes for --replace when nobody can answer", async () => {
    const file = await backupFile(seed);
    const ctx = testContext();
    expect(await run(ctx, "import", file, "--replace")).toMatchObject({
      code: 1,
      err: "pomo: This deletes all your sessions, tags and settings and puts the backup in their place. Add --yes to confirm.\n",
    });
  });

  it("explains an invalid backup", async () => {
    const file = join(tempDir(), "bad.json");
    writeFileSync(file, '{"format":"something-else"}');
    expect((await run(testContext(), "import", file)).err).toBe(
      "pomo: This is not an open-pomodoro backup file\n",
    );
  });

  it("explains a missing or unreadable file", async () => {
    const dir = tempDir();
    expect((await run(testContext(), "import", join(dir, "nope.json"))).err).toBe(
      `pomo: ${join(dir, "nope.json")} doesn't exist\n`,
    );
    expect((await run(testContext(), "import", dir)).err).toBe(`pomo: Can't read ${dir}: EISDIR\n`);
    expect(existsSync(dir)).toBe(true);
  });
});
