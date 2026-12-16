import { afterEach } from "vitest";
import { createDataDir } from "./run-pomo.js";

/** A fresh POMO_DATA_DIR per call, removed after the test. */
export function useDataDirs(): () => string {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });
  return () => {
    const dir = createDataDir();
    cleanups.push(dir.cleanup);
    return dir.path;
  };
}
