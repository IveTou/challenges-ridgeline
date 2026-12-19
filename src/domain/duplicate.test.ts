import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DraftQuote } from "./draft.js";
import { findDuplicateOf } from "./duplicate.js";

const original: DraftQuote = {
  draftId: "DQ-24102",
  rfqId: "RFQ-1010",
  customerId: "C1008",
  createdAt: "2026-10-12T08:11:00-05:00",
  preparedBy: "S02",
  proposedDiscountPct: 18,
  lines: [
    {
      line: 1,
      partNumber: "RL142504",
      description: "screw",
      quantity: 3,
      unit: "BX",
      extractionConfidence: 0.97,
    },
    {
      line: 2,
      partNumber: "RL153354",
      description: "gloves",
      quantity: 5,
      unit: "BX",
      extractionConfidence: 0.97,
    },
    {
      line: 3,
      partNumber: "RL165909",
      description: "o-ring",
      quantity: 4,
      unit: "PK",
      extractionConfidence: 0.97,
    },
  ],
};

const resubmitted: DraftQuote = {
  ...original,
  draftId: "DQ-24110",
  createdAt: "2026-10-12T09:25:00-05:00",
};

describe("findDuplicateOf", () => {
  it("marks DQ-24110 as a duplicate of DQ-24102", () => {
    const duplicate = findDuplicateOf(resubmitted, [original]);
    assert.equal(duplicate?.draftId, "DQ-24102");
  });

  it("does not match a different line set", () => {
    const different: DraftQuote = {
      ...resubmitted,
      lines: [
        {
          ...resubmitted.lines[0]!,
          quantity: 9,
        },
      ],
    };
    assert.equal(findDuplicateOf(different, [original]), null);
  });
});
