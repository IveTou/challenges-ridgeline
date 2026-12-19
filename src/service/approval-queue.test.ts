import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { Approval } from "../domain/approval.js";
import type { Approver, ApproverRole } from "../domain/approver.js";
import type { AuditEntry } from "../domain/audit.js";
import type { DraftQuote } from "../domain/draft.js";
import { ForbiddenError } from "../domain/errors.js";
import type { RuleVersion } from "../domain/rule.js";
import type { ApprovalStore } from "../store/approval-store.js";
import type { AuditStore } from "../store/audit-store.js";
import type { ReportingData } from "../store/reporting-store.js";
import {
  approveDraft,
  listApprovals,
  rejectDraft,
} from "./approval-queue.js";

const nowIso = "2026-10-12T09:30:00-05:00";

const approvers: Approver[] = [
  {
    approverId: "S01",
    name: "Maria Lopez",
    role: "quote_specialist",
    region: "ALL",
    backupApproverId: "S02",
    outOfOfficeFrom: null,
    outOfOfficeTo: null,
  },
  {
    approverId: "S02",
    name: "Kevin Tran",
    role: "quote_specialist",
    region: "ALL",
    backupApproverId: "S03",
    outOfOfficeFrom: null,
    outOfOfficeTo: null,
  },
  {
    approverId: "U01",
    name: "Priya Nair",
    role: "regional_manager",
    region: "West",
    backupApproverId: "U04",
    outOfOfficeFrom: null,
    outOfOfficeTo: null,
  },
];

const reporting: ReportingData = {
  products: [],
  customers: [
    { customerId: "C1002", region: "West", pricingTier: "standard" },
  ],
  contracts: [],
  approvers,
  exportedAt: "2026-10-11T02:00:00-05:00",
};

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
  effectiveAt: nowIso,
  createdAt: nowIso,
};

function draft(draftId: string): DraftQuote {
  return {
    draftId,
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
}

function approval(
  draftId: string,
  overrides: Partial<Approval> = {},
): Approval {
  return {
    id: randomUUID(),
    draftId,
    rfqId: "RFQ-1009",
    status: "pending_specialist",
    requiredRole: "quote_specialist",
    routedApproverId: "S01",
    backupUsed: false,
    processedResult: {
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
    },
    decidedBy: null,
    decidedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

function memoryApprovals(
  initial: Approval[],
): ApprovalStore & { rows: Map<string, Approval> } {
  const rows = new Map(initial.map((row) => [row.draftId, row]));
  return {
    rows,
    async save(row) {
      rows.set(row.draftId, row);
    },
    async getByDraftId(draftId) {
      return rows.get(draftId) ?? null;
    },
    async saveWithAudit(row) {
      rows.set(row.draftId, row);
    },
    async listForApprover(approverId: string, role: ApproverRole) {
      const status =
        role === "quote_specialist" ? "pending_specialist" : "pending_approver";
      return [...rows.values()].filter(
        (row) =>
          row.routedApproverId === approverId && row.status === status,
      );
    },
  };
}

function deps(approvals: ApprovalStore, drafts: DraftQuote[]) {
  const auditStore: AuditStore = {
    async append(_entry: AuditEntry) {
      return;
    },
  };
  return {
    reportingStore: {
      exists: async () => true,
      load: async () => reporting,
    },
    draftStore: {
      exists: async () => true,
      readAll: async () => drafts,
    },
    approvalStore: approvals,
    ruleStore: {
      current: async () => rules,
      append: async () => undefined,
      getByVersion: async () => rules,
    },
    auditStore,
    terminal: () => undefined,
    nowIso,
  };
}

describe("approval queue", () => {
  it("lists only the logged-in person's queue", async () => {
    const approvals = memoryApprovals([
      approval("DQ-24101"),
      approval("DQ-24102", { routedApproverId: "S02" }),
    ]);
    const listed = await listApprovals(
      deps(approvals, [draft("DQ-24101"), draft("DQ-24102")]),
      "S01",
    );
    assert.deepEqual(
      listed.map((row) => row.draftId),
      ["DQ-24101"],
    );
  });

  it("refuses a non-routed actor", async () => {
    const approvals = memoryApprovals([approval("DQ-24101")]);
    await assert.rejects(
      () =>
        approveDraft(
          deps(approvals, [draft("DQ-24101")]),
          "S02",
          "DQ-24101",
        ),
      ForbiddenError,
    );
  });

  it("approves a low-tier quote to approved", async () => {
    const approvals = memoryApprovals([approval("DQ-24101")]);
    const next = await approveDraft(
      deps(approvals, [draft("DQ-24101")]),
      "S01",
      "DQ-24101",
    );
    assert.equal(next.status, "approved");
    assert.equal(next.decidedBy, "S01");
  });

  it("approves a high-tier quote to pending_approver", async () => {
    const approvals = memoryApprovals([
      approval("DQ-24102", {
        processedResult: {
          netTotalUsd: 132.46,
          listTotalUsd: 161.54,
          effectiveDiscountPct: 18,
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
        },
      }),
    ]);
    const next = await approveDraft(
      deps(approvals, [draft("DQ-24102")]),
      "S01",
      "DQ-24102",
    );
    assert.equal(next.status, "pending_approver");
    assert.equal(next.requiredRole, "regional_manager");
    assert.equal(next.routedApproverId, "U01");
  });

  it("rejects a routed quote", async () => {
    const approvals = memoryApprovals([approval("DQ-24101")]);
    const next = await rejectDraft(
      deps(approvals, [draft("DQ-24101")]),
      "S01",
      "DQ-24101",
    );
    assert.equal(next.status, "rejected");
    assert.equal(next.decidedBy, "S01");
  });
});
