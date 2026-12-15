import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/main.tsx"],
  format: "esm",
  platform: "node",
  target: "node26",
  dts: false,
  // Workspace packages ship as TypeScript source, so bundle them into the CLI.
  deps: { alwaysBundle: [/^@open-pomodoro\//] },
});
