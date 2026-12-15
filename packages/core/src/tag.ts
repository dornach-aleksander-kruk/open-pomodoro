import { z } from "zod";
import type { Result } from "./settings.js";

export const MAX_TAG_NAME_LENGTH = 40;

export const TagSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(MAX_TAG_NAME_LENGTH),
  /** #rrggbb, or null for the default color. */
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, "Expected a color as #rrggbb")
    .transform((c) => c.toLowerCase())
    .nullable()
    .default(null),
  /** Archived tags are hidden from pickers but kept for history and stats. */
  archived: z.boolean().default(false),
});

export type Tag = z.infer<typeof TagSchema>;

/** Validates a tag name typed by the user and normalizes its whitespace. */
export function parseTagName(raw: string): Result<string> {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name === "") return { ok: false, error: "A tag name can't be empty" };
  if (name.length > MAX_TAG_NAME_LENGTH) {
    return { ok: false, error: `A tag name can be at most ${MAX_TAG_NAME_LENGTH} characters` };
  }
  return { ok: true, value: name };
}

/** Finds a tag by name, ignoring case, as users type it on the command line. */
export function findTagByName(tags: readonly Tag[], name: string): Tag | undefined {
  const wanted = name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return tags.find((t) => t.name.toLocaleLowerCase() === wanted);
}
