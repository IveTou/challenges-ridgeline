import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type pg from "pg";
import type { Approval } from "../../domain/approval.js";
import { AuditWriteError } from "../../domain/errors.js";
import { createPool } from "./pool.js";
import { migrate } from "./migrate.js";
import { PostgresApprovalStore } from "./approval-store.js";
import { PostgresAuditStore } from "./audit-store.js";

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgres://ridgeline:change-me@localhost:5433/ridgeline";

function sampleApproval(draftId: string): Approval {
  return {
    id: randomUUID(),
    draftId,
    rfqId: "RFQ-1009",
    status: "pending_specialist",
    requiredRole: "quote_specialist",
    routedApproverId: "S01",
    backupUsed: false,
    processedResult: {
      netTotalUsd: 435.23,
      listTotalUsd: 473.08,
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
    createdAt: "2026-10-12T09:30:00-05:00",
    updatedAt: "2026-10-12T09:30:00-05:00",
  };
}

describe("Postgres ApprovalStore", () => {
  let pool: pg.Pool;
  let store: PostgresApprovalStore;

  before(async () => {
    pool = createPool(databaseUrl);
    await migrate(pool);
    store = new PostgresApprovalStore(pool);
  });

  after(async () => {
    await pool.end();
  });

  it("saves and reloads routing, status, and processed result", async () => {
    const draftId = `DQ-${randomUUID()}`;
    const approval = sampleApproval(draftId);
    await store.save(approval);

    const loaded = await store.getByDraftId(draftId);
    assert.ok(loaded);
    assert.equal(loaded.draftId, draftId);
    assert.equal(loaded.rfqId, "RFQ-1009");
    assert.equal(loaded.status, "pending_specialist");
    assert.equal(loaded.requiredRole, "quote_specialist");
    assert.equal(loaded.routedApproverId, "S01");
    assert.equal(loaded.processedResult.netTotalUsd, 435.23);
    assert.equal(loaded.processedResult.lines[0]?.partNumber, "RL104165");
  });

  it("stores no raw draft payload on the approval row", async () => {
    const draftId = `DQ-${randomUUID()}`;
    await store.save(sampleApproval(draftId));

    const result = await pool.query<{ processed_result: Record<string, unknown> }>(
      `SELECT processed_result FROM approvals WHERE draft_id = $1`,
      [draftId],
    );
    const payload = result.rows[0]?.processed_result ?? {};
    assert.equal("draft" in payload, false);
    assert.equal("lines" in payload, true);
    assert.equal("customerId" in payload, false);
    assert.equal("draft_id" in payload, false);
  });

  it("writes decidedBy and decidedAt later on the same approval", async () => {
    const draftId = `DQ-${randomUUID()}`;
    const approval = sampleApproval(draftId);
    await store.save(approval);

    await store.save({
      ...approval,
      status: "approved",
      decidedBy: "S01",
      decidedAt: "2026-10-12T10:00:00-05:00",
      updatedAt: "2026-10-12T10:00:00-05:00",
    });

    const loaded = await store.getByDraftId(draftId);
    assert.equal(loaded?.status, "approved");
    assert.equal(loaded?.decidedBy, "S01");
    assert.equal(loaded?.decidedAt, "2026-10-12T15:00:00.000Z");
  });

  it("lists only the routed person's current queue", async () => {
    const specialistDraft = `DQ-${randomUUID()}`;
    const otherSpecialistDraft = `DQ-${randomUUID()}`;
    const managerDraft = `DQ-${randomUUID()}`;
    const vpDraft = `DQ-${randomUUID()}`;

    await store.save({
      ...sampleApproval(specialistDraft),
      routedApproverId: "S01",
    });
    await store.save({
      ...sampleApproval(otherSpecialistDraft),
      routedApproverId: "S02",
    });
    await store.save({
      ...sampleApproval(managerDraft),
      status: "pending_approver",
      requiredRole: "regional_manager",
      routedApproverId: "U01",
    });
    await store.save({
      ...sampleApproval(vpDraft),
      status: "pending_approver",
      requiredRole: "vp_sales",
      routedApproverId: "U05",
    });

    const specialistQueue = await store.listForApprover("S01", "quote_specialist");
    const managerQueue = await store.listForApprover("U01", "regional_manager");
    const vpQueue = await store.listForApprover("U05", "vp_sales");

    assert.equal(
      specialistQueue.some((row) => row.draftId === specialistDraft),
      true,
    );
    assert.equal(
      specialistQueue.some((row) => row.draftId === otherSpecialistDraft),
      false,
    );
    assert.equal(
      specialistQueue.every((row) => row.status === "pending_specialist"),
      true,
    );
    assert.equal(
      managerQueue.some((row) => row.draftId === managerDraft),
      true,
    );
    assert.equal(
      managerQueue.every((row) => row.status === "pending_approver"),
      true,
    );
    assert.equal(
      vpQueue.some((row) => row.draftId === vpDraft),
      true,
    );
    assert.equal(
      vpQueue.every((row) => row.routedApproverId === "U05"),
      true,
    );
  });

  it("rolls back the approval write when the audit insert fails", async () => {
    const auditStore = new PostgresAuditStore(pool);
    const existingAuditId = randomUUID();
    await auditStore.append({
      id: existingAuditId,
      actor: "system",
      action: "approval.save",
      entityType: "approval",
      entityId: "existing",
      occurredAt: "2026-10-12T09:30:00-05:00",
      statusBefore: null,
      statusAfter: "pending_specialist",
      error: null,
      details: {},
    });

    const draftId = `DQ-${randomUUID()}`;
    await assert.rejects(
      () =>
        store.saveWithAudit(sampleApproval(draftId), {
          id: existingAuditId,
          actor: "system",
          action: "approval.save",
          entityType: "approval",
          entityId: draftId,
          occurredAt: "2026-10-12T09:30:00-05:00",
          statusBefore: null,
          statusAfter: "pending_specialist",
          error: null,
          details: {},
        }),
      AuditWriteError,
    );

    assert.equal(await store.getByDraftId(draftId), null);
  });
});
