import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { approverSchema } from "./approver.js";

const validApprover = {
  approverId: "S01",
  name: "Maria Lopez",
  role: "quote_specialist",
  region: "ALL",
  backupApproverId: "S02",
  outOfOfficeFrom: null,
  outOfOfficeTo: null,
};

describe("approverSchema", () => {
  it("accepts a valid approver", () => {
    const parsed = approverSchema.parse(validApprover);
    assert.equal(parsed.approverId, "S01");
    assert.equal(parsed.role, "quote_specialist");
  });

  it("rejects an unknown role", () => {
    const result = approverSchema.safeParse({
      ...validApprover,
      role: "intern",
    });
    assert.equal(result.success, false);
  });
});
