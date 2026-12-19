import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Approval } from "../domain/approval.js";
import type { Approver, ApproverRole } from "../domain/approver.js";
import type { AuditEntry } from "../domain/audit.js";
import type { DraftQuote } from "../domain/draft.js";
import type { RuleVersion } from "../domain/rule.js";
import type { ApprovalStore } from "../store/approval-store.js";
import type { ReportingData } from "../store/reporting-store.js";
import { createApp } from "./app.js";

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

const other: Approver = {
  ...specialist,
  approverId: "S02",
  name: "Kevin Tran",
  backupApproverId: "S03",
};

const reporting: ReportingData = {
  products: [],
  customers: [
    { customerId: "C1002", region: "West", pricingTier: "standard" },
  ],
  contracts: [],
  approvers: [specialist, other],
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

describe("HTTP login and approval routes", () => {
  let server: Server;
  let baseUrl: string;

  before(async () => {
    const app = createApp({
      reportingStore: {
        exists: async () => true,
        load: async () => reporting,
      },
      draftStore: {
        exists: async () => true,
        readAll: async () => [draft],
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
    });
    server = createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("server address missing");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it("logs in a known approver", async () => {
    const response = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ approverId: "S01" }),
    });
    assert.equal(response.status, 200);
    const body = (await response.json()) as { approverId: string };
    assert.equal(body.approverId, "S01");
  });

  it("rejects an unknown login", async () => {
    const response = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ approverId: "U99" }),
    });
    assert.equal(response.status, 401);
  });

  it("rejects invalid login input", async () => {
    const response = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 400);
  });

  it("lists the routed specialist queue", async () => {
    const response = await fetch(`${baseUrl}/approvals`, {
      headers: { "X-Approver-Id": "S01" },
    });
    assert.equal(response.status, 200);
    const body = (await response.json()) as Array<{ draftId: string }>;
    assert.equal(body[0]?.draftId, "DQ-24101");
  });

  it("refuses approve from a non-routed person", async () => {
    const response = await fetch(`${baseUrl}/approvals/DQ-24101/approve`, {
      method: "POST",
      headers: { "X-Approver-Id": "S02" },
    });
    assert.equal(response.status, 403);
  });
});
