import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DraftQuote } from "./draft.js";
import {
  applyDiscount,
  effectiveDiscountPct,
  priceDraft,
  selectLinePrice,
  stockLineResult,
} from "./pricing.js";

const nowIso = "2026-10-12T09:30:00-05:00";

const draft: DraftQuote = {
  draftId: "DQ-24101",
  rfqId: "RFQ-1009",
  customerId: "C1001",
  createdAt: "2026-10-12T08:05:00-05:00",
  preparedBy: "S01",
  proposedDiscountPct: 10,
  lines: [
    {
      line: 1,
      partNumber: "RL143309",
      description: "part",
      quantity: 2,
      unit: "EA",
      extractionConfidence: 0.97,
    },
  ],
};

describe("pricing", () => {
  it("uses a valid contract price", () => {
    const selected = selectLinePrice(
      10,
      {
        customerId: "C1001",
        partNumber: "RL143309",
        contractPrice: 8,
        validFrom: "2026-01-01",
        validTo: "2026-12-31",
      },
      "2026-10-12",
    );
    assert.equal(selected.priceSource, "contract");
    assert.equal(selected.unitPriceUsd, 8);
  });

  it("uses list price when no contract exists", () => {
    const selected = selectLinePrice(10, undefined, "2026-10-12");
    assert.equal(selected.priceSource, "list");
    assert.equal(selected.unitPriceUsd, 10);
  });

  it("uses list price and flags an expired contract", () => {
    const selected = selectLinePrice(
      10,
      {
        customerId: "C1001",
        partNumber: "RL143309",
        contractPrice: 8,
        validFrom: "2025-01-01",
        validTo: "2026-09-01",
      },
      "2026-10-12",
    );
    assert.equal(selected.priceSource, "list");
    assert.deepEqual(selected.flags, ["expired_contract"]);
  });

  it("applies the proposed discount and effective discount", () => {
    assert.equal(applyDiscount(100, 10), 90);
    assert.equal(effectiveDiscountPct(90, 100), 10);
  });

  it("flags stale export, stale stock, not found, out of stock, and unavailable", () => {
    const products = new Map([
      ["RL143309", { partNumber: "RL143309", listPrice: 10, status: "active" }],
    ]);

    const stale = priceDraft({
      draft,
      products,
      contracts: [],
      stock: new Map([
        [
          "RL143309",
          {
            partNumber: "RL143309",
            warehouses: { DAL: 4 },
            asOf: "2026-10-10T08:00:00-05:00",
            status: "ok",
          },
        ],
      ]),
      exportedAt: "2026-10-10T02:00:00-05:00",
      nowIso,
    });
    assert.equal(stale.flags.includes("stale_export"), true);
    assert.equal(stale.flags.includes("stale_stock"), true);

    assert.deepEqual(
      stockLineResult({
        partNumber: "RL143309",
        warehouses: {},
        asOf: null,
        status: "not_found",
      }).flags,
      ["part_not_found"],
    );
    assert.deepEqual(
      stockLineResult({
        partNumber: "RL143309",
        warehouses: { DAL: 0, PHX: 0 },
        asOf: nowIso,
        status: "ok",
      }).flags,
      ["out_of_stock"],
    );
    assert.deepEqual(
      stockLineResult({
        partNumber: "RL143309",
        warehouses: {},
        asOf: null,
        status: "unavailable",
      }).flags,
      ["stock_unavailable"],
    );
  });
});
