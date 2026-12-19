import { loadEnvFile } from "../src/load-env.js";
import { runMigrateCli } from "../src/store/postgres/migrate.js";

loadEnvFile();

try {
  await runMigrateCli();
} catch (error) {
  const message = error instanceof Error ? error.message : "migration failed";
  console.error(message);
  process.exitCode = 1;
}
