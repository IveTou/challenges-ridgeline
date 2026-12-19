import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { Approval } from "../domain/approval.js";
import type { ApproverRole } from "../domain/approver.js";
import type { AuditEntry } from "../domain/audit.js";
import type { DraftQuote } from "../domain/draft.js";
import type { RuleVersion } from "../domain/rule.js";
import type { ApprovalStore } from "../store/approval-store.js";
import type { AuditStore } from "../store/audit-store.js";
import { FileDraftStore } from "../store/draft-store.js";
import { FileReportingStore } from "../store/reporting-store.js";
import { FileRoutingResultsStore } from "../store/routing-results-store.js";
import type { RuleStore } from "../store/rule-store.js";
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

const sampleApprovers = [
  {
    approverId: "U01",
    name: "Priya Nair",
    role: "regional_manager" as const,
    region: "West",
    backupApproverId: "U04",
    outOfOfficeFrom: null,
    outOfOfficeTo: null,
  },
  {
    approverId: "S01",
    name: "Maria Lopez",
    role: "quote_specialist" as const,
    region: "ALL",
    backupApproverId: "S02",
    outOfOfficeFrom: null,
    outOfOfficeTo: null,
  },
];

function memoryAudit(): { store: AuditStore; entries: AuditEntry[] } {
  const entries: AuditEntry[] = [];
  return {
    entries,
    store: {
      async append(entry) {
        entries.push(entry);
      },
    },
  };
}

function memoryApprovals(): ApprovalStore & { rows: Map<string, Approval> } {
  const rows = new Map<string, Approval>();
  return {
    rows,
    async save(approval) {
      rows.set(approval.draftId, approval);
    },
    async getByDraftId(draftId) {
      return rows.get(draftId) ?? null;
    },
    async saveWithAudit(approval) {
      rows.set(approval.draftId, approval);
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

const ruleStore: RuleStore = {
  async current() {
    return rules;
  },
  async append() {
    return;
  },
  async getByVersion() {
    return rules;
  },
};

describe("processDrafts", () => {
  it("prices a stubbed draft and continues after stock_unavailable", async () => {
    const audit = memoryAudit();
    const approvals = memoryApprovals();
    const dir = await mkdtemp(path.join(os.tmpdir(), "process-drafts-"));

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
          approvers: sampleApprovers,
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
      auditStore: audit.store,
      approvalStore: approvals,
      ruleStore,
      routingResultsStore: new FileRoutingResultsStore(
        path.join(dir, "routing_results.json"),
      ),
      terminal: () => undefined,
      nowIso: "2026-10-12T09:30:00-05:00",
    });

    assert.equal(processed.length, 2);
    assert.equal(processed[0]?.result.lines[0]?.stockStatus, "unavailable");
    assert.equal(processed[0]?.result.flags.includes("stock_unavailable"), true);
    assert.equal(processed[1]?.draftId, "DQ-24102");
    assert.equal(
      audit.entries.some((entry) => entry.action === "stock.check"),
      true,
    );
    assert.equal(
      audit.entries.some((entry) => entry.action === "draft.price"),
      true,
    );
    assert.equal(approvals.rows.get("DQ-24101")?.status, "pending_specialist");
  });

  it("routes sample drafts, skips DQ-24110, and writes routing results", async () => {
    const audit = memoryAudit();
    const approvals = memoryApprovals();
    const dir = await mkdtemp(path.join(os.tmpdir(), "routing-sample-"));
    const resultsPath = path.join(dir, "outputs", "routing_results.json");

    await processDrafts({
      draftStore: new FileDraftStore("data-pack_platform/draft_quotes.json"),
      reportingStore: new FileReportingStore(
        "data-pack_platform/reporting_db",
      ),
      stockClient: {
        health: async () => true,
        getStock: async (partNumbers) =>
          partNumbers.map((partNumber) => ({
            partNumber,
            warehouses: { DAL: 100 },
            asOf: "2026-10-12T08:00:00-05:00",
            status: "ok" as const,
          })),
      },
      auditStore: audit.store,
      approvalStore: approvals,
      ruleStore,
      routingResultsStore: new FileRoutingResultsStore(resultsPath),
      terminal: () => undefined,
      nowIso: "2026-10-12T09:30:00-05:00",
    });

    const results = JSON.parse(await readFile(resultsPath, "utf8")) as Array<{
      draft_id: string;
      status: string;
      approver_id: string | null;
      duplicate_of: string | null;
    }>;

    assert.equal(results.length, 10);
    assert.deepEqual(
      results.map((row) => row.draft_id),
      [
        "DQ-24101",
        "DQ-24102",
        "DQ-24103",
        "DQ-24104",
        "DQ-24105",
        "DQ-24106",
        "DQ-24107",
        "DQ-24108",
        "DQ-24109",
        "DQ-24110",
      ],
    );

    const duplicate = results.find((row) => row.draft_id === "DQ-24110");
    assert.equal(duplicate?.status, "duplicate");
    assert.equal(duplicate?.duplicate_of, "DQ-24102");
    assert.equal(approvals.rows.has("DQ-24110"), false);
    assert.equal(approvals.rows.size, 9);

    const saved = approvals.rows.get("DQ-24102");
    assert.equal(saved?.status, "pending_specialist");
    assert.equal(saved?.requiredRole, "quote_specialist");
    assert.equal(saved?.routedApproverId, "S02");

    const westManager = results.find((row) => row.draft_id === "DQ-24102");
    assert.equal(westManager?.status, "approver_required");
    assert.equal(westManager?.approver_id, "U01");

    const vp = results.find((row) => row.draft_id === "DQ-24104");
    assert.equal(vp?.status, "approver_required");
    assert.equal(vp?.approver_id, "U05");

    const centralBackup = results.find((row) => row.draft_id === "DQ-24106");
    assert.equal(centralBackup?.status, "approver_required");
    assert.equal(centralBackup?.approver_id, "U04");

    assert.equal(
      audit.entries.some((entry) => entry.action === "draft.duplicate"),
      true,
    );
  });
});
