import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";
import { requireDatabaseUrl } from "./pool.js";

function runMigrate(env: NodeJS.ProcessEnv): Promise<{
  code: number | null;
  stdout: string;
  stderr: string;
}> {
  return new Promise((resolve, reject) => {
    const child = spawn("npx", ["tsx", "scripts/db-migrate.ts"], {
      env,
      cwd: process.cwd(),
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

describe("db migrate", () => {
  it("requires DATABASE_URL", () => {
    assert.throws(() => requireDatabaseUrl({}), /DATABASE_URL is required/);
  });

  it("exits non-zero without printing a connection secret", async () => {
    const result = await runMigrate({
      ...process.env,
      DATABASE_URL: "",
    });
    assert.notEqual(result.code, 0);
    const output = `${result.stdout}\n${result.stderr}`;
    assert.match(output, /DATABASE_URL is required/);
    assert.equal(output.includes("postgres://"), false);
    assert.equal(output.includes("change-me"), false);
  });
});
