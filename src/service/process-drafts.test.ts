import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditEntry } from "../domain/audit.js";
import type { DraftQuote } from "../domain/draft.js";
import type { AuditStore } from "../store/audit-store.js";
import { processDrafts } from "./process-drafts.js";

const draft: DraftQuote = {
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
      description: "bearing",
      quantity: 2,
      unit: "EA",
      extractionConfidence: 0.97,
    },
  ],
};

const nextDraft: DraftQuote = {
  ...draft,
  draftId: "DQ-24102",
  rfqId: "RFQ-1010",
};

describe("processDrafts", () => {
  it("prices a stubbed draft and continues after stock_unavailable", async () => {
    const entries: AuditEntry[] = [];
    const auditStore: AuditStore = {
      async append(entry) {
        entries.push(entry);
      },
    };

    const processed = await processDrafts({
      draftStore: {
        exists: async () => true,
        readAll: async () => [draft, nextDraft],
      },
      reportingStore: {
        exists: async () => true,
        load: async () => ({
          products: [
            { partNumber: "RL104165", listPrice: 9.3, status: "active" },
          ],
          customers: [
            { customerId: "C1002", region: "West", pricingTier: "standard" },
          ],
          contracts: [],
          exportedAt: "2026-10-11T02:00:00-05:00",
        }),
      },
      stockClient: {
        health: async () => true,
        getStock: async (partNumbers) =>
          partNumbers.map((partNumber) => ({
            partNumber,
            warehouses: {},
            asOf: null,
            status: "unavailable" as const,
          })),
      },
      auditStore,
      terminal: () => undefined,
      nowIso: "2026-10-12T09:30:00-05:00",
    });

    assert.equal(processed.length, 2);
    assert.equal(processed[0]?.result.lines[0]?.stockStatus, "unavailable");
    assert.equal(processed[0]?.result.flags.includes("stock_unavailable"), true);
    assert.equal(processed[1]?.draftId, "DQ-24102");
    assert.equal(entries.some((entry) => entry.action === "stock.check"), true);
    assert.equal(entries.some((entry) => entry.action === "draft.price"), true);
  });
});
