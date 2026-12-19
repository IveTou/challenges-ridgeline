import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { InvalidInputError } from "../domain/errors.js";
import { FileDraftStore } from "./draft-store.js";

const sampleDraftFile = {
  drafts: [
    {
      draft_id: "DQ-24101",
      rfq_id: "RFQ-1009",
      customer_id: "C1002",
      created_at: "2026-10-12T08:05:00-05:00",
      prepared_by: "S01",
      proposed_discount_pct: 8,
      lines: [
        {
          line: 1,
          part_number: "RL104165",
          description: "Deep groove ball bearing",
          quantity: 30,
          unit: "EA",
          extraction_confidence: 0.97,
        },
      ],
    },
  ],
};

describe("FileDraftStore", () => {
  it("reads and maps a sample-shaped draft file", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "drafts-"));
    const filePath = path.join(dir, "draft_quotes.json");
    await writeFile(filePath, JSON.stringify(sampleDraftFile));

    const store = new FileDraftStore(filePath);
    assert.equal(await store.exists(), true);
    const drafts = await store.readAll();
    assert.equal(drafts[0]?.draftId, "DQ-24101");
    assert.equal(drafts[0]?.lines[0]?.partNumber, "RL104165");
  });

  it("rejects invalid draft input", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "drafts-"));
    const filePath = path.join(dir, "draft_quotes.json");
    await writeFile(filePath, JSON.stringify({ drafts: [{ draft_id: "x" }] }));

    const store = new FileDraftStore(filePath);
    await assert.rejects(() => store.readAll(), InvalidInputError);
  });
});
