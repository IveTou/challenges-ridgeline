import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contractPriceSchema,
  customerSchema,
  exportMetadataSchema,
  productSchema,
} from "./reporting.js";

describe("reporting schemas", () => {
  it("accepts valid reporting rows", () => {
    assert.equal(
      productSchema.parse({
        partNumber: "RL104165",
        listPrice: 12.5,
        status: "active",
      }).partNumber,
      "RL104165",
    );
    assert.equal(
      customerSchema.parse({
        customerId: "C1002",
        region: "West",
        pricingTier: "standard",
      }).customerId,
      "C1002",
    );
    assert.equal(
      contractPriceSchema.parse({
        customerId: "C1001",
        partNumber: "RL143309",
        contractPrice: 2.54,
        validFrom: "2026-01-01",
        validTo: "2026-12-31",
      }).contractPrice,
      2.54,
    );
    assert.equal(
      exportMetadataSchema.parse({
        exportedAt: "2026-10-11T02:00:00-05:00",
      }).exportedAt,
      "2026-10-11T02:00:00-05:00",
    );
  });

  it("rejects a contract price with an invalid date", () => {
    const result = contractPriceSchema.safeParse({
      customerId: "C1001",
      partNumber: "RL143309",
      contractPrice: 2.54,
      validFrom: "01/01/2026",
      validTo: "2026-12-31",
    });
    assert.equal(result.success, false);
  });
});
