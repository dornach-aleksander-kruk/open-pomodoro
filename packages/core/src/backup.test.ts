import { describe, expect, it } from "vitest";
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  type BackupData,
  createBackup,
  parseBackup,
  serializeBackup,
} from "./backup.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import type { Tag } from "./tag.js";
import { finished, MINUTE, T0 } from "./test-helpers.js";

const NOW = T0 + 8 * 60 * MINUTE;
const tags: Tag[] = [
  { id: "t1", name: "Writing", color: "#e5484d", archived: false },
  { id: "t2", name: "Old", color: null, archived: true },
];

function sampleData(): BackupData {
  return {
    settings: { ...DEFAULT_SETTINGS, focusMinutes: 50, dailyGoal: 8 },
    tags,
    sessions: [
      finished({
        id: "b",
        startedAt: T0 + 30 * MINUTE,
        tagId: "t1",
        note: 'chapter 2, with "quotes" and ünïcödé',
        interruptionsInternal: 2,
        interruptionsExternal: 1,
      }),
      finished({ id: "a", kind: "short_break", status: "skipped", endedAt: T0 + 2 * MINUTE }),
      finished({
        id: "c",
        startedAt: T0 + 60 * MINUTE,
        pausedTotalMs: 5 * MINUTE,
        endedAt: T0 + 90 * MINUTE,
      }),
    ],
  };
}

/** Takes a valid backup, changes it, and serializes it back. */
function tamper(
  change: (file: Record<string, unknown> & { sessions: Record<string, unknown>[] }) => void,
) {
  const file = JSON.parse(serializeBackup(sampleData(), NOW));
  change(file);
  return JSON.stringify(file);
}

describe("createBackup", () => {
  it("writes the format header and ISO timestamps", () => {
    const backup = createBackup(sampleData(), NOW);
    expect(backup).toMatchObject({
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: new Date(NOW).toISOString(),
    });
    expect(backup.sessions[0]).toMatchObject({
      id: "a",
      startedAt: new Date(T0).toISOString(),
      endedAt: new Date(T0 + 2 * MINUTE).toISOString(),
    });
  });

  it("orders sessions by start time and leaves out active ones", () => {
    const data = sampleData();
    data.sessions.push(finished({ id: "running", status: "running", endedAt: null }));
    expect(createBackup(data, NOW).sessions.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("does not include the transient pausedAt field", () => {
    expect(createBackup(sampleData(), NOW).sessions[0]).not.toHaveProperty("pausedAt");
  });
});

describe("serializeBackup and parseBackup", () => {
  it("round-trips settings, tags and sessions", () => {
    const data = sampleData();
    const parsed = parseBackup(serializeBackup(data, NOW));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.settings).toEqual(data.settings);
    expect(parsed.value.tags).toEqual(data.tags);
    expect(parsed.value.sessions).toEqual(
      [...data.sessions].sort((a, b) => a.startedAt - b.startedAt),
    );
  });

  it("produces readable, newline-terminated JSON", () => {
    const text = serializeBackup(sampleData(), NOW);
    expect(text.endsWith("}\n")).toBe(true);
    expect(text).toContain('\n  "format": "open-pomodoro-backup"');
  });

  it("round-trips an empty backup", () => {
    const empty: BackupData = { settings: DEFAULT_SETTINGS, tags: [], sessions: [] };
    expect(parseBackup(serializeBackup(empty, NOW))).toEqual({ ok: true, value: empty });
  });

  it("accepts timestamps with a UTC offset", () => {
    const text = tamper((file) => {
      file.sessions[0]!.startedAt = "2026-03-10T09:00:00+01:00";
    });
    const parsed = parseBackup(text);
    expect(parsed.ok && parsed.value.sessions[0]?.startedAt).toBe(T0);
  });

  it("fills in settings added after the backup was made", () => {
    const text = tamper((file) => {
      delete (file.settings as Record<string, unknown>).weekStartsOn;
    });
    const parsed = parseBackup(text);
    expect(parsed.ok && parsed.value.settings.weekStartsOn).toBe(DEFAULT_SETTINGS.weekStartsOn);
  });
});

describe("parseBackup errors", () => {
  const error = (text: string) => {
    const result = parseBackup(text);
    expect(result.ok).toBe(false);
    return result.ok ? "" : result.error;
  };

  it("rejects text that isn't JSON", () => {
    expect(error("{ not json")).toBe("The file is not valid JSON");
  });

  it.each(["[]", "null", "42", '{"format":"something-else"}'])(
    "rejects %s as not a backup file",
    (text) => {
      expect(error(text)).toBe("This is not an open-pomodoro backup file");
    },
  );

  it("explains a backup from a newer version", () => {
    const text = tamper((file) => {
      file.schemaVersion = BACKUP_SCHEMA_VERSION + 1;
    });
    expect(error(text)).toContain("Update open-pomodoro");
  });

  it("points at the invalid field", () => {
    const text = tamper((file) => {
      file.sessions[1]!.kind = "nap";
    });
    expect(error(text)).toMatch(/sessions\.1\.kind/);
  });

  it("rejects active sessions", () => {
    const text = tamper((file) => {
      file.sessions[0]!.status = "running";
    });
    expect(error(text)).toMatch(/sessions\.0\.status/);
  });

  it("rejects references to unknown tags", () => {
    const text = tamper((file) => {
      file.sessions[1]!.tagId = "missing";
    });
    expect(error(text)).toContain("sessions.1.tagId: Unknown tag");
  });

  it("rejects duplicate ids", () => {
    const text = tamper((file) => {
      file.sessions[1]!.id = file.sessions[0]!.id;
      (file.tags as Tag[])[1]!.id = "t1";
    });
    const message = error(text);
    expect(message).toContain("Duplicate session id");
    expect(message).toContain("Duplicate tag id");
  });

  it("rejects sessions that end before they start or pause too long", () => {
    const text = tamper((file) => {
      file.sessions[0]!.endedAt = "2020-01-01T00:00:00Z";
      file.sessions[2]!.pausedTotalMs = 999 * MINUTE;
    });
    const message = error(text);
    expect(message).toContain("sessions.0.endedAt: Ends before it starts");
    expect(message).toContain("sessions.2.pausedTotalMs");
  });

  it("rejects invalid settings", () => {
    const text = tamper((file) => {
      (file.settings as Record<string, unknown>).focusMinutes = 0;
    });
    expect(error(text)).toContain("settings.focusMinutes");
  });

  it("lists at most 5 problems", () => {
    const text = tamper((file) => {
      for (const session of file.sessions) {
        session.plannedMs = -1;
        session.interruptionsInternal = -1;
      }
    });
    const message = error(text);
    expect(message.split("\n").filter((l) => l.startsWith("- sessions"))).toHaveLength(5);
    expect(message).toContain("...and 1 more");
  });
});
