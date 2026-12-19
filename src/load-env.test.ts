import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { loadEnvFile } from "./load-env.js";

describe("loadEnvFile", () => {
  it("loads values from a .env file", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ridgeline-env-"));
    await writeFile(path.join(dir, ".env"), "RIDGELINE_ENV_TEST=from-file\n");
    const previous = process.env.RIDGELINE_ENV_TEST;
    delete process.env.RIDGELINE_ENV_TEST;

    try {
      loadEnvFile(dir);
      assert.equal(process.env.RIDGELINE_ENV_TEST, "from-file");
    } finally {
      if (previous === undefined) {
        delete process.env.RIDGELINE_ENV_TEST;
      } else {
        process.env.RIDGELINE_ENV_TEST = previous;
      }
    }
  });

  it("does not override variables already in the environment", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ridgeline-env-"));
    await writeFile(path.join(dir, ".env"), "RIDGELINE_ENV_KEEP=from-file\n");
    const previous = process.env.RIDGELINE_ENV_KEEP;
    process.env.RIDGELINE_ENV_KEEP = "from-process";

    try {
      loadEnvFile(dir);
      assert.equal(process.env.RIDGELINE_ENV_KEEP, "from-process");
    } finally {
      if (previous === undefined) {
        delete process.env.RIDGELINE_ENV_KEEP;
      } else {
        process.env.RIDGELINE_ENV_KEEP = previous;
      }
    }
  });

  it("does nothing when .env is missing", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ridgeline-env-"));
    assert.doesNotThrow(() => loadEnvFile(dir));
  });
});
