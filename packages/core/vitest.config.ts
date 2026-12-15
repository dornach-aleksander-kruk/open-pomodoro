import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Day boundaries depend on local time; pin a zone with DST to test it.
    env: { TZ: "Europe/Warsaw" },
  },
});
