import { build } from "tsdown";
import config from "../tsdown.config.js";

export default async function setup() {
  await build({ ...config, logLevel: "warn" });
}
