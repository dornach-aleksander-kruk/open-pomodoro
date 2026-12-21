import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Day boundaries depend on local time; pin a zone with DST to test it.
    env: { TZ: "Europe/Warsaw" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // Entry points only wire real I/O together; the e2e tests run them.
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/test-helpers.ts",
        "src/tui/test-app.tsx",
        "src/main.ts",
        "src/cli.tsx",
      ],
      reporter: ["text", "html"],
      thresholds: { statements: 100, functions: 100, lines: 100, branches: 95 },
    },
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["src/**/*.test.{ts,tsx}"] },
      },
      {
        extends: true,
        test: {
          name: "e2e",
          include: ["e2e/**/*.e2e.test.ts"],
          // Builds dist/main.mjs once, so e2e tests run the real binary.
          globalSetup: ["e2e/global-setup.ts"],
          testTimeout: 20_000,
        },
      },
      {
        extends: true,
        test: {
          name: "package",
          include: ["e2e-package/**/*.e2e.test.ts"],
          // Packs the CLI and installs the tarball with npm, which needs the network.
          globalSetup: ["e2e-package/global-setup.ts"],
          testTimeout: 20_000,
        },
      },
    ],
  },
});
