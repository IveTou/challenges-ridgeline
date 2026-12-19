import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { draftQuoteSchema, draftQuotesFileSchema } from "./draft.js";

const validDraft = {
  draftId: "DQ-24101",
  rfqId: "RFQ-1009",
  customerId: "C1002",
  createdAt: "2026-10-12T08:05:00-05:00",
  preparedBy: "S01",
  proposedDiscountPct: 8,
  lines: [
    {
      line: 1,
      partNumber: "RL104165",
      description: "Deep groove ball bearing 6205-2RS, rubber sealed both sides",
      quantity: 30,
      unit: "EA",
      extractionConfidence: 0.97,
    },
  ],
};

describe("draft schemas", () => {
  it("accepts a valid draft quote", () => {
    const parsed = draftQuoteSchema.parse(validDraft);
    assert.equal(parsed.draftId, "DQ-24101");
    assert.equal(parsed.lines[0]?.partNumber, "RL104165");
  });

  it("accepts a drafts file", () => {
    const parsed = draftQuotesFileSchema.parse({ drafts: [validDraft] });
    assert.equal(parsed.drafts.length, 1);
  });

  it("rejects a draft with no lines", () => {
    const result = draftQuoteSchema.safeParse({ ...validDraft, lines: [] });
    assert.equal(result.success, false);
  });
});
