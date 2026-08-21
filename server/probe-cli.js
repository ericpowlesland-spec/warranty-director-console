import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { probeHub } from "./hub.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (existsSync(join(root, ".env"))) {
  const { config } = await import("dotenv");
  config({ path: join(root, ".env") });
}

const report = await probeHub();
console.log(JSON.stringify(report, null, 2));
