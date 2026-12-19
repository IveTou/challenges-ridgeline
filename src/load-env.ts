import { existsSync } from "node:fs";
import path from "node:path";

export function loadEnvFile(cwd: string = process.cwd()): void {
  const envPath = path.join(cwd, ".env");
  if (!existsSync(envPath)) {
    return;
  }
  process.loadEnvFile(envPath);
}
