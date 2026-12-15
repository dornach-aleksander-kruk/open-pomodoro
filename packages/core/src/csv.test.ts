import { describe, expect, it } from "vitest";
import { CSV_COLUMNS, escapeCsvField, formatLocalDateTime, sessionsToCsv } from "./csv.js";
import type { Tag } from "./tag.js";
import { finished, MINUTE, T0 } from "./test-helpers.js";

const tags: Tag[] = [{ id: "t1", name: "Writing", color: null, archived: false }];
const options = { dayStartsAt: "04:00" };

/** Minimal RFC 4180 parser, to check the output reads back correctly. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\r" && text[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else field += c;
  }
  return rows;
}

describe("escapeCsvField", () => {
  it("leaves plain values alone", () => {
    expect(escapeCsvField("hello world")).toBe("hello world");
    expect(escapeCsvField("")).toBe("");
    expect(escapeCsvField("zażółć")).toBe("zażółć");
  });

  it("quotes commas, quotes, line breaks and edge whitespace", () => {
    expect(escapeCsvField("a,b")).toBe('"a,b"');
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvField("line\nbreak")).toBe('"line\nbreak"');
    expect(escapeCsvField(" padded ")).toBe('" padded "');
  });

  it.each(["=SUM(A1:A9)", "+1", "-1", "@cmd", "\tx"])("defuses the formula %j", (value) => {
    expect(escapeCsvField(value).replace(/^"/, "")).toMatch(/^'/);
  });
});

describe("formatLocalDateTime", () => {
  it("formats local time", () => {
    expect(formatLocalDateTime(T0 + 5 * MINUTE + 7_000)).toBe("2026-03-10 09:05:07");
  });
});

describe("sessionsToCsv", () => {
  it("writes only the header when there are no sessions", () => {
    expect(sessionsToCsv([], tags, options)).toBe(`${CSV_COLUMNS.join(",")}\r\n`);
  });

  it("writes one row per finished session, oldest first", () => {
    const csv = sessionsToCsv(
      [
        finished({ id: "late", startedAt: T0 + 60 * MINUTE, tagId: "t1" }),
        finished({
          id: "early",
          status: "abandoned",
          endedAt: T0 + 12 * MINUTE,
          pausedTotalMs: 2 * MINUTE,
          interruptionsInternal: 1,
          interruptionsExternal: 3,
        }),
        finished({ id: "active", status: "running", endedAt: null }),
      ],
      tags,
      options,
    );
    const [header, first, second, ...rest] = parseCsv(csv);
    expect(header).toEqual([...CSV_COLUMNS]);
    expect(first).toEqual([
      "early",
      "2026-03-10",
      "focus",
      "abandoned",
      "2026-03-10 09:00:00",
      "2026-03-10 09:12:00",
      "25",
      "10",
      "2",
      "",
      "",
      "1",
      "3",
    ]);
    expect(second?.[0]).toBe("late");
    expect(second?.[9]).toBe("Writing");
    expect(rest).toEqual([]);
  });

  it("round-trips tricky notes through a CSV parser", () => {
    const note = 'Call with "Ann", then\nreview; =danger';
    const csv = sessionsToCsv([finished({ note })], tags, options);
    expect(parseCsv(csv)[1]?.[10]).toBe(note);
  });

  it("defuses formulas in notes", () => {
    const csv = sessionsToCsv([finished({ note: '=HYPERLINK("x")' })], tags, options);
    expect(parseCsv(csv)[1]?.[10]).toBe('\'=HYPERLINK("x")');
  });

  it("uses CRLF line endings and ends with one", () => {
    const csv = sessionsToCsv([finished()], tags, options);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(3);
  });

  it("rounds minutes to two decimals", () => {
    const csv = sessionsToCsv(
      [finished({ status: "abandoned", endedAt: T0 + 100_000 })],
      tags,
      options,
    );
    expect(parseCsv(csv)[1]?.[7]).toBe("1.67");
  });

  it("puts late-night sessions on the previous day and leaves unknown tags blank", () => {
    const lateNight = finished({ startedAt: new Date(2026, 2, 11, 1, 0).getTime(), tagId: "gone" });
    const row = parseCsv(sessionsToCsv([lateNight], tags, options))[1];
    expect(row?.[1]).toBe("2026-03-10");
    expect(row?.[9]).toBe("");
  });
});
