import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { Approval } from "./domain/approval.js";
import type { Approver, ApproverRole } from "./domain/approver.js";
import type { AuditEntry } from "./domain/audit.js";
import type { RuleVersion } from "./domain/rule.js";
import type { ApprovalStore } from "./store/approval-store.js";
import type { ReportingData } from "./store/reporting-store.js";
import { runCli, type CliDeps } from "./cli.js";

const nowIso = "2026-10-12T09:30:00-05:00";

const specialist: Approver = {
  approverId: "S01",
  name: "Maria Lopez",
  role: "quote_specialist",
  region: "ALL",
  backupApproverId: "S02",
  outOfOfficeFrom: null,
  outOfOfficeTo: null,
};

const reporting: ReportingData = {
  products: [],
  customers: [],
  contracts: [],
  approvers: [specialist],
  exportedAt: "2026-10-11T02:00:00-05:00",
};

const pending: Approval = {
  id: randomUUID(),
  draftId: "DQ-24101",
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

function memoryApprovals(): ApprovalStore {
  const rows = new Map<string, Approval>([[pending.draftId, pending]]);
  return {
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

function deps(): CliDeps {
  return {
    reportingStore: {
      exists: async () => true,
      load: async () => reporting,
    },
    draftStore: {
      exists: async () => true,
      readAll: async () => [],
    },
    approvalStore: memoryApprovals(),
    ruleStore: {
      current: async () => rules,
      append: async () => undefined,
      getByVersion: async () => rules,
    },
    auditStore: {
      async append(_entry: AuditEntry) {
        return;
      },
    },
    terminal: () => undefined,
    nowIso,
  };
}

describe("CLI", () => {
  it("logs in S01", async () => {
    const result = await runCli(["login", "S01"], deps());
    assert.equal(result.exitCode, 0);
    const body = JSON.parse(result.output) as { approverId: string };
    assert.equal(body.approverId, "S01");
  });

  it("lists the specialist queue", async () => {
    const result = await runCli(["list", "--approver", "S01"], deps());
    assert.equal(result.exitCode, 0);
    const body = JSON.parse(result.output) as Array<{ draftId: string }>;
    assert.equal(body[0]?.draftId, "DQ-24101");
  });

  it("rejects invalid input", async () => {
    const result = await runCli(["list"], deps());
    assert.equal(result.exitCode, 1);
    assert.match(result.output, /--approver is required/);
  });
});
