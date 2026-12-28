import fs from "node:fs";
import path from "node:path";

/** Load .env and .env.local the way Next.js does, for scripts run with tsx. Existing variables win. */
export function loadEnv(): void {
  for (const name of [".env.local", ".env"]) {
    const file = path.resolve(process.cwd(), name);
    if (fs.existsSync(file)) process.loadEnvFile(file);
  }
}
