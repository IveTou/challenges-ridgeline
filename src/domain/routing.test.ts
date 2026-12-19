import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProcessedResult } from "./approval.js";
import type { Approver } from "./approver.js";
import type { DraftQuote } from "./draft.js";
import type { RuleVersion } from "./rule.js";
import {
  assignSpecialist,
  routeAfterSpecialist,
  specialistReviewFlags,
} from "./routing.js";

const onDate = "2026-10-12";

const rules: RuleVersion = {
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

const approvers = new Map<string, Approver>(
  (
    [
      {
        approverId: "U01",
        name: "Priya Nair",
        role: "regional_manager",
        region: "West",
        backupApproverId: "U04",
        outOfOfficeFrom: null,
        outOfOfficeTo: null,
      },
      {
        approverId: "U02",
        name: "Tom Becker",
        role: "regional_manager",
        region: "Central",
        backupApproverId: "U04",
        outOfOfficeFrom: "2026-10-12",
        outOfOfficeTo: "2026-10-16",
      },
      {
        approverId: "U04",
        name: "Grant Holloway",
        role: "sales_operations_director",
        region: "ALL",
        backupApproverId: "U05",
        outOfOfficeFrom: null,
        outOfOfficeTo: null,
      },
      {
        approverId: "U05",
        name: "Dana Whitfield",
        role: "vp_sales",
        region: "ALL",
        backupApproverId: null,
        outOfOfficeFrom: null,
        outOfOfficeTo: null,
      },
      {
        approverId: "S01",
        name: "Maria Lopez",
        role: "quote_specialist",
        region: "ALL",
        backupApproverId: "S02",
        outOfOfficeFrom: null,
        outOfOfficeTo: null,
      },
    ] as Approver[]
  ).map((approver) => [approver.approverId, approver]),
);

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

function result(overrides: Partial<ProcessedResult> = {}): ProcessedResult {
  return {
    netTotalUsd: 1000,
    listTotalUsd: 1100,
    effectiveDiscountPct: 8,
    flags: [],
    lines: [
      {
        line: 1,
        partNumber: "RL104165",
        unitPriceUsd: 9.3,
        priceSource: "list",
        flags: [],
        stockStatus: "available",
      },
    ],
    ...overrides,
  };
}

describe("routing", () => {
  it("assigns the preparing specialist", () => {
    const assigned = assignSpecialist(draft, approvers, onDate);
    assert.equal(assigned.routedApproverId, "S01");
    assert.equal(assigned.requiredRole, "quote_specialist");
    assert.equal(assigned.backupUsed, false);
  });

  it("keeps a low discount and low total with the specialist", () => {
    const route = routeAfterSpecialist({
      result: result(),
      rules,
      customerRegion: "West",
      specialistId: "S01",
      approvers,
      onDate,
    });
    assert.equal(route.status, "approved");
    assert.equal(route.routingStatus, "specialist_only");
    assert.equal(route.nextApproverId, null);
  });

  it("routes a manager-tier quote to the regional manager", () => {
    const route = routeAfterSpecialist({
      result: result({ effectiveDiscountPct: 18, netTotalUsd: 132.46 }),
      rules,
      customerRegion: "West",
      specialistId: "S02",
      approvers,
      onDate,
    });
    assert.equal(route.status, "pending_approver");
    assert.equal(route.requiredRole, "regional_manager");
    assert.equal(route.routedApproverId, "U01");
    assert.equal(route.backupUsed, false);
  });

  it("routes a VP-tier quote to the VP", () => {
    const route = routeAfterSpecialist({
      result: result({ effectiveDiscountPct: 30, netTotalUsd: 2191 }),
      rules,
      customerRegion: "East",
      specialistId: "S03",
      approvers,
      onDate,
    });
    assert.equal(route.requiredRole, "vp_sales");
    assert.equal(route.routedApproverId, "U05");
  });

  it("routes a Central manager quote to backup U04 when U02 is out", () => {
    const route = routeAfterSpecialist({
      result: result({ effectiveDiscountPct: 16, netTotalUsd: 1409.86 }),
      rules,
      customerRegion: "Central",
      specialistId: "S03",
      approvers,
      onDate,
    });
    assert.equal(route.requiredRole, "regional_manager");
    assert.equal(route.routedApproverId, "U04");
    assert.equal(route.backupUsed, true);
  });

  it("collects each specialist-review flag", () => {
    const flags = specialistReviewFlags(
      {
        ...draft,
        lines: [
          {
            ...draft.lines[0]!,
            extractionConfidence: 0.62,
          },
        ],
      },
      result({
        flags: ["stale_stock", "stale_export", "stock_unavailable"],
        lines: [
          {
            line: 1,
            partNumber: "RL104165",
            unitPriceUsd: 9.3,
            priceSource: "list",
            flags: [
              "expired_contract",
              "part_not_found",
              "out_of_stock",
              "stock_unavailable",
            ],
            stockStatus: "unavailable",
          },
        ],
      }),
      rules.confidenceMin,
    );

    const reasons = flags.map((flag) => flag.reason);
    assert.equal(reasons.includes("extraction confidence 0.62"), true);
    assert.equal(reasons.includes("expired contract"), true);
    assert.equal(reasons.includes("part not found"), true);
    assert.equal(reasons.includes("out of stock"), true);
    assert.equal(reasons.includes("stock unavailable after retries"), true);
    assert.equal(reasons.includes("stale stock reading"), true);
    assert.equal(reasons.includes("stale reporting export"), true);
  });
});
