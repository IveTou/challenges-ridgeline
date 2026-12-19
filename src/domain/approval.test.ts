import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { approvalSchema } from "./approval.js";

const validApproval = {
  id: "22222222-2222-4222-8222-222222222222",
  draftId: "DQ-24101",
  rfqId: "RFQ-1009",
  status: "pending_specialist",
  requiredRole: "quote_specialist",
  routedApproverId: "S01",
  backupUsed: false,
  processedResult: {
    netTotalUsd: 1200,
    listTotalUsd: 1300,
    effectiveDiscountPct: 7.7,
    flags: [],
    lines: [
      {
        line: 1,
        partNumber: "RL104165",
        unitPriceUsd: 12.5,
        priceSource: "contract",
        flags: [],
        stockStatus: "available",
      },
    ],
  },
  decidedBy: null,
  decidedAt: null,
  createdAt: "2026-10-12T09:30:00-05:00",
  updatedAt: "2026-10-12T09:30:00-05:00",
};

describe("approvalSchema", () => {
  it("accepts a processed approval without a raw draft payload", () => {
    const parsed = approvalSchema.parse(validApproval);
    assert.equal(parsed.draftId, "DQ-24101");
    assert.equal(parsed.rfqId, "RFQ-1009");
    assert.equal(parsed.status, "pending_specialist");
    assert.equal(parsed.processedResult.lines[0]?.partNumber, "RL104165");
  });

  it("rejects a raw draft copy on the approval record", () => {
    const result = approvalSchema.safeParse({
      ...validApproval,
      draft: { draft_id: "DQ-24101", lines: [] },
    });
    assert.equal(result.success, false);
  });

  it("rejects an unknown status", () => {
    const result = approvalSchema.safeParse({
      ...validApproval,
      status: "sent",
    });
    assert.equal(result.success, false);
  });
});
