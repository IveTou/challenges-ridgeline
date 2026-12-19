import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ruleVersionSchema } from "./rule.js";

const validRule = {
  id: "11111111-1111-4111-8111-111111111111",
  version: 1,
  specialistDiscountPct: 15,
  managerDiscountPct: 25,
  netTotalLimitUsd: 25000,
  confidenceMin: 0.85,
  stockMaxAgeHours: 24,
  exportMaxAgeHours: 36,
  author: "system",
  effectiveAt: "2026-10-12T09:30:00-05:00",
  createdAt: "2026-10-12T09:30:00-05:00",
};

describe("ruleVersionSchema", () => {
  it("accepts the current Ridgeline policy as version 1", () => {
    const parsed = ruleVersionSchema.parse(validRule);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.specialistDiscountPct, 15);
    assert.equal(parsed.managerDiscountPct, 25);
    assert.equal(parsed.netTotalLimitUsd, 25000);
    assert.equal(parsed.confidenceMin, 0.85);
    assert.equal(parsed.stockMaxAgeHours, 24);
    assert.equal(parsed.exportMaxAgeHours, 36);
  });

  it("rejects a missing author", () => {
    const result = ruleVersionSchema.safeParse({ ...validRule, author: "" });
    assert.equal(result.success, false);
  });
});
