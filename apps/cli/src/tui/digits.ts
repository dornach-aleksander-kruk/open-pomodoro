const GLYPHS: Record<string, readonly string[]> = {
  "0": ["███", "█ █", "█ █", "█ █", "███"],
  "1": [" █ ", "██ ", " █ ", " █ ", "███"],
  "2": ["███", "  █", "███", "█  ", "███"],
  "3": ["███", "  █", "███", "  █", "███"],
  "4": ["█ █", "█ █", "███", "  █", "  █"],
  "5": ["███", "█  ", "███", "  █", "███"],
  "6": ["███", "█  ", "███", "█ █", "███"],
  "7": ["███", "  █", "  █", "  █", "  █"],
  "8": ["███", "█ █", "███", "█ █", "███"],
  "9": ["███", "█ █", "███", "  █", "███"],
  ":": [" ", "█", " ", "█", " "],
};
const HEIGHT = 5;

/** A clock such as "24:59" in large digits, one string per row. Every pixel is two columns wide. */
export function bigClock(clock: string): string[] {
  const glyphs = [...clock].map((char) => GLYPHS[char] ?? []);
  return Array.from({ length: HEIGHT }, (_, row) =>
    glyphs
      .map((glyph) => [...(glyph[row] ?? "")].map((pixel) => pixel.repeat(2)).join(""))
      .join("  "),
  );
}

/** A progress bar of the given width; `progress` is 0 to 1. */
export function progressBar(progress: number, width: number): { done: string; left: string } {
  const filled = Math.round(Math.min(1, Math.max(0, progress)) * width);
  return { done: "━".repeat(filled), left: "─".repeat(width - filled) };
}

/** Completed sessions toward the goal, one dot each; extra ones are only in the number. */
export function goalDots(completed: number, goal: number): string {
  const filled = Math.min(completed, goal);
  return "●".repeat(filled) + "○".repeat(goal - filled);
}
