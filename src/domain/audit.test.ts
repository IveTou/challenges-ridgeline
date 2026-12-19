import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditEntrySchema } from "./audit.js";

const validAudit = {
  id: "33333333-3333-4333-8333-333333333333",
  actor: "system",
  action: "approval.save",
  entityType: "approval",
  entityId: "DQ-24101",
  occurredAt: "2026-10-12T09:30:00-05:00",
  statusBefore: null,
  statusAfter: "pending_specialist",
  error: null,
  details: { rfqId: "RFQ-1009" },
};

describe("auditEntrySchema", () => {
  it("accepts who, what, when, and status before and after", () => {
    const parsed = auditEntrySchema.parse(validAudit);
    assert.equal(parsed.actor, "system");
    assert.equal(parsed.action, "approval.save");
    assert.equal(parsed.statusAfter, "pending_specialist");
  });

  it("accepts an error entry", () => {
    const parsed = auditEntrySchema.parse({
      ...validAudit,
      action: "startup.check",
      statusAfter: "failed",
      error: "stock API unavailable",
    });
    assert.equal(parsed.error, "stock API unavailable");
  });

  it("rejects a missing actor", () => {
    const result = auditEntrySchema.safeParse({ ...validAudit, actor: "" });
    assert.equal(result.success, false);
  });
});
