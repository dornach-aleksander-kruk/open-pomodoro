import { describe, expect, it } from "vitest";
import {
  addDays,
  dayKeyOf,
  dayRange,
  dayStart,
  daysBetween,
  eachDay,
  isDayKey,
  parseTimeOfDay,
  weekdayOf,
  weekStartOf,
} from "./calendar.js";

// Tests run with TZ=Europe/Warsaw (see vitest.config.ts).
const local = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();
const HOUR = 3_600_000;

describe("test environment", () => {
  it("runs in Europe/Warsaw", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Europe/Warsaw");
  });
});

describe("parseTimeOfDay", () => {
  it("parses HH:MM", () => {
    expect(parseTimeOfDay("04:00")).toEqual({ hours: 4, minutes: 0 });
    expect(parseTimeOfDay("23:59")).toEqual({ hours: 23, minutes: 59 });
  });

  it.each(["4:00", "24:00", "12:60", "", "noon"])("rejects %j", (time) => {
    expect(() => parseTimeOfDay(time)).toThrow(RangeError);
  });
});

describe("isDayKey", () => {
  it.each(["2026-01-01", "2024-02-29", "2026-12-31"])("accepts %s", (key) => {
    expect(isDayKey(key)).toBe(true);
  });

  it.each(["2026-02-29", "2026-13-01", "2026-00-10", "2026-1-1", "20260101", "x"])(
    "rejects %s",
    (key) => {
      expect(isDayKey(key)).toBe(false);
    },
  );
});

describe("dayKeyOf", () => {
  it("uses the calendar date when the day starts at midnight", () => {
    expect(dayKeyOf(local(2026, 3, 10, 0, 0), "00:00")).toBe("2026-03-10");
    expect(dayKeyOf(local(2026, 3, 10, 23, 59), "00:00")).toBe("2026-03-10");
  });

  it("counts work before the day start toward the previous day", () => {
    expect(dayKeyOf(local(2026, 3, 10, 3, 59), "04:00")).toBe("2026-03-09");
    expect(dayKeyOf(local(2026, 3, 10, 4, 0), "04:00")).toBe("2026-03-10");
  });

  it("crosses month and year boundaries", () => {
    expect(dayKeyOf(local(2026, 1, 1, 1, 30), "04:00")).toBe("2025-12-31");
    expect(dayKeyOf(local(2026, 3, 1, 2, 0), "04:00")).toBe("2026-02-28");
  });

  it("handles the night clocks go forward (29 March 2026)", () => {
    expect(dayKeyOf(local(2026, 3, 29, 1, 30), "04:00")).toBe("2026-03-28");
    expect(dayKeyOf(local(2026, 3, 29, 4, 0), "04:00")).toBe("2026-03-29");
  });

  it("handles the night clocks go back (25 October 2026)", () => {
    const firstTwoThirty = local(2026, 10, 25, 2, 30);
    expect(dayKeyOf(firstTwoThirty, "04:00")).toBe("2026-10-24");
    expect(dayKeyOf(firstTwoThirty + HOUR, "04:00")).toBe("2026-10-24");
    expect(dayKeyOf(local(2026, 10, 25, 4, 0), "04:00")).toBe("2026-10-25");
  });
});

describe("dayStart and dayRange", () => {
  it("starts the day at the configured local time", () => {
    expect(dayStart("2026-03-10", "04:00")).toBe(local(2026, 3, 10, 4, 0));
  });

  it("is consistent with dayKeyOf at both edges", () => {
    const { start, end } = dayRange("2026-03-10", "04:00");
    expect(dayKeyOf(start, "04:00")).toBe("2026-03-10");
    expect(dayKeyOf(end - 1, "04:00")).toBe("2026-03-10");
    expect(dayKeyOf(end, "04:00")).toBe("2026-03-11");
  });

  it("is 24 hours on a normal day", () => {
    const { start, end } = dayRange("2026-03-10", "04:00");
    expect(end - start).toBe(24 * HOUR);
  });

  it("is 23 hours when clocks go forward and 25 when they go back", () => {
    const spring = dayRange("2026-03-28", "04:00");
    expect(spring.end - spring.start).toBe(23 * HOUR);
    const autumn = dayRange("2026-10-24", "04:00");
    expect(autumn.end - autumn.start).toBe(25 * HOUR);
  });
});

describe("addDays and daysBetween", () => {
  it("adds and subtracts days across boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-10", 0)).toBe("2026-03-10");
  });

  it("counts whole days, ignoring DST", () => {
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31);
    expect(daysBetween("2026-04-01", "2026-03-01")).toBe(-31);
    expect(daysBetween("2026-01-01", "2027-01-01")).toBe(365);
  });

  it("rejects invalid keys", () => {
    expect(() => addDays("2026-02-30", 1)).toThrow(RangeError);
  });
});

describe("weekdayOf and weekStartOf", () => {
  it("returns the weekday", () => {
    expect(weekdayOf("2026-03-09")).toBe(1); // Monday
    expect(weekdayOf("2026-03-15")).toBe(0); // Sunday
  });

  it("finds the Monday of the week", () => {
    expect(weekStartOf("2026-03-09", 1)).toBe("2026-03-09");
    expect(weekStartOf("2026-03-12", 1)).toBe("2026-03-09");
    expect(weekStartOf("2026-03-15", 1)).toBe("2026-03-09");
    expect(weekStartOf("2026-03-16", 1)).toBe("2026-03-16");
  });

  it("supports weeks starting on Sunday or Saturday", () => {
    expect(weekStartOf("2026-03-12", 0)).toBe("2026-03-08");
    expect(weekStartOf("2026-03-15", 0)).toBe("2026-03-15");
    expect(weekStartOf("2026-03-12", 6)).toBe("2026-03-07");
  });

  it("crosses a year boundary", () => {
    expect(weekStartOf("2027-01-01", 1)).toBe("2026-12-28");
  });
});

describe("eachDay", () => {
  it("lists days inclusively", () => {
    expect(eachDay("2026-02-27", "2026-03-02")).toEqual([
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
      "2026-03-02",
    ]);
  });

  it("returns one day for a single-day range and none for a reversed one", () => {
    expect(eachDay("2026-03-10", "2026-03-10")).toEqual(["2026-03-10"]);
    expect(eachDay("2026-03-10", "2026-03-09")).toEqual([]);
  });
});
