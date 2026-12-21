import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/main.ts"],
  format: "esm",
  platform: "node",
  target: "node22.22",
  dts: false,
  // Workspace packages ship as TypeScript source, so bundle them into the CLI.
  deps: { alwaysBundle: [/^@open-pomodoro\//] },
  // The bundled storage code can't find its migrations next to its source, so ship them in dist.
  copy: [{ from: "../../packages/storage/migrations", to: "dist" }],
});
