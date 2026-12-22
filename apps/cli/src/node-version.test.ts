import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unsupportedNodeMessage } from "./node-version.js";

describe("unsupportedNodeMessage", () => {
  it.each([
    "22.22.2",
    "22.22.3",
    "22.23.0",
    "24.15.0",
    "24.16.1",
    "26.0.0",
    "27.1.0",
    "26.0.0-rc.1",
  ])("accepts Node %s", (version) => {
    expect(unsupportedNodeMessage(version)).toBeUndefined();
  });

  it.each(["18.20.0", "20.19.0", "22.13.0", "22.22.1", "23.11.0", "24.14.9", "25.9.0"])(
    "rejects Node %s, saying which versions work",
    (version) => {
      const message = unsupportedNodeMessage(version);
      expect(message).toContain("needs Node.js 22.22.2+, 24.15+ or 26+");
      expect(message).toContain(`this is Node.js ${version}.`);
    },
  );

  it("matches engines in package.json", () => {
    const { engines } = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { engines: { node: string } };
    // If this fails, update node-version.ts along with engines.
    expect(engines.node).toBe("^22.22.2 || ^24.15.0 || >=26");
  });
});
