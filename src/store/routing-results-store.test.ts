import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { FileRoutingResultsStore } from "./routing-results-store.js";

describe("FileRoutingResultsStore", () => {
  it("writes routing results in the challenge file shape", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "routing-results-"));
    const filePath = path.join(dir, "outputs", "routing_results.json");
    const store = new FileRoutingResultsStore(filePath);

    await store.write([
      {
        draftId: "DQ-24102",
        status: "approver_required",
        netTotal: 132.46,
        effectiveDiscountPct: 18,
        approverId: "U01",
        specialistReviewFlags: [],
        duplicateOf: null,
      },
    ]);

    const written = JSON.parse(await readFile(filePath, "utf8")) as unknown;
    assert.deepEqual(written, [
      {
        draft_id: "DQ-24102",
        status: "approver_required",
        net_total: 132.46,
        effective_discount_pct: 18,
        approver_id: "U01",
        specialist_review_flags: [],
        duplicate_of: null,
      },
    ]);
  });
});
