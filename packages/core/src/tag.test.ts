import { describe, expect, it } from "vitest";
import { findTagByName, MAX_TAG_NAME_LENGTH, parseTagName, type Tag, TagSchema } from "./tag.js";

describe("TagSchema", () => {
  it("fills in defaults and normalizes the color", () => {
    expect(TagSchema.parse({ id: "t1", name: " writing " })).toEqual({
      id: "t1",
      name: "writing",
      color: null,
      archived: false,
    });
    expect(TagSchema.parse({ id: "t1", name: "x", color: "#AABBCC" }).color).toBe("#aabbcc");
  });

  it.each([
    [{ id: "", name: "x" }],
    [{ id: "t", name: "   " }],
    [{ id: "t", name: "x".repeat(MAX_TAG_NAME_LENGTH + 1) }],
    [{ id: "t", name: "x", color: "red" }],
    [{ id: "t", name: "x", color: "#abc" }],
  ])("rejects %j", (input) => {
    expect(TagSchema.safeParse(input).success).toBe(false);
  });
});

describe("parseTagName", () => {
  it("trims and collapses whitespace", () => {
    expect(parseTagName("  open   source ")).toEqual({ ok: true, value: "open source" });
  });

  it("keeps non-ASCII names", () => {
    expect(parseTagName("nauka języków")).toEqual({ ok: true, value: "nauka języków" });
  });

  it("rejects empty and too long names", () => {
    expect(parseTagName("   ").ok).toBe(false);
    expect(parseTagName("x".repeat(MAX_TAG_NAME_LENGTH)).ok).toBe(true);
    expect(parseTagName("x".repeat(MAX_TAG_NAME_LENGTH + 1)).ok).toBe(false);
  });
});

describe("findTagByName", () => {
  const tags: Tag[] = [
    { id: "t1", name: "Writing", color: null, archived: false },
    { id: "t2", name: "Open Source", color: null, archived: true },
  ];

  it("matches case-insensitively and ignores extra whitespace", () => {
    expect(findTagByName(tags, "writing")?.id).toBe("t1");
    expect(findTagByName(tags, "  open   source ")?.id).toBe("t2");
  });

  it("returns undefined when there is no match", () => {
    expect(findTagByName(tags, "reading")).toBeUndefined();
  });
});
