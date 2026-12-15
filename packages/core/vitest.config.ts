import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Day boundaries depend on local time; pin a zone with DST to test it.
    env: { TZ: "Europe/Warsaw" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/test-helpers.ts", "src/index.ts"],
      reporter: ["text", "html"],
      // core is pure logic, so it stays fully covered.
      thresholds: { statements: 100, functions: 100, lines: 100, branches: 95 },
    },
  },
});
