import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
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
    ],
  },
});
