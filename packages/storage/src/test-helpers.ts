import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { type Database, openDatabase } from "./database.js";

export const MINUTE = 60_000;

/** 2026-03-10 09:00 local time (Europe/Warsaw in tests). */
export const T0 = new Date(2026, 2, 10, 9, 0).getTime();

/** Temporary directories removed after each test. Call at the top of a describe block. */
export function useTempDirs(): () => string {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    const dir = mkdtempSync(join(tmpdir(), "pomo-storage-"));
    dirs.push(dir);
    return dir;
  };
}

/** A migrated in-memory database, closed after the test. */
export function useMemoryDatabase(): () => Database {
  const open: Database[] = [];
  afterEach(() => {
    for (const db of open.splice(0)) db.$client.close();
  });
  return () => {
    const db = openDatabase(":memory:");
    open.push(db);
    return db;
  };
}
