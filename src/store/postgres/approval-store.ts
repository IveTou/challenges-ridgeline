import type pg from "pg";
import { approvalSchema, type Approval } from "../../domain/approval.js";
import { auditEntrySchema, type AuditEntry } from "../../domain/audit.js";
import { AuditWriteError } from "../../domain/errors.js";
import type { ApproverRole } from "../../domain/approver.js";
import type { ApprovalStore } from "../approval-store.js";

type ApprovalRow = {
  id: string;
  draft_id: string;
  rfq_id: string;
  status: string;
  required_role: string;
  routed_approver_id: string;
  backup_used: boolean;
  processed_result: unknown;
  decided_by: string | null;
  decided_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapApproval(row: ApprovalRow): Approval {
  return approvalSchema.parse({
    id: row.id,
    draftId: row.draft_id,
    rfqId: row.rfq_id,
    status: row.status,
    requiredRole: row.required_role,
    routedApproverId: row.routed_approver_id,
    backupUsed: row.backup_used,
    processedResult: row.processed_result,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at ? toIso(row.decided_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  });
}

async function upsertApproval(
  client: pg.Pool | pg.PoolClient,
  approval: Approval,
): Promise<void> {
  const parsed = approvalSchema.parse(approval);
  await client.query(
    `INSERT INTO approvals (
      id, draft_id, rfq_id, status, required_role, routed_approver_id,
      backup_used, processed_result, decided_by, decided_at, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12)
    ON CONFLICT (draft_id) DO UPDATE SET
      rfq_id = EXCLUDED.rfq_id,
      status = EXCLUDED.status,
      required_role = EXCLUDED.required_role,
      routed_approver_id = EXCLUDED.routed_approver_id,
      backup_used = EXCLUDED.backup_used,
      processed_result = EXCLUDED.processed_result,
      decided_by = EXCLUDED.decided_by,
      decided_at = EXCLUDED.decided_at,
      updated_at = EXCLUDED.updated_at`,
    [
      parsed.id,
      parsed.draftId,
      parsed.rfqId,
      parsed.status,
      parsed.requiredRole,
      parsed.routedApproverId,
      parsed.backupUsed,
      JSON.stringify(parsed.processedResult),
      parsed.decidedBy,
      parsed.decidedAt,
      parsed.createdAt,
      parsed.updatedAt,
    ],
  );
}

async function insertAudit(
  client: pg.Pool | pg.PoolClient,
  entry: AuditEntry,
): Promise<void> {
  const parsed = auditEntrySchema.parse(entry);
  await client.query(
    `INSERT INTO audit_log (
      id, actor, action, entity_type, entity_id, occurred_at,
      status_before, status_after, error, details
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
    [
      parsed.id,
      parsed.actor,
      parsed.action,
      parsed.entityType,
      parsed.entityId,
      parsed.occurredAt,
      parsed.statusBefore,
      parsed.statusAfter,
      parsed.error,
      JSON.stringify(parsed.details),
    ],
  );
}

export class PostgresApprovalStore implements ApprovalStore {
  constructor(private readonly pool: pg.Pool) {}

  async save(approval: Approval): Promise<void> {
    await upsertApproval(this.pool, approval);
  }

  async getByDraftId(draftId: string): Promise<Approval | null> {
    const result = await this.pool.query<ApprovalRow>(
      `SELECT * FROM approvals WHERE draft_id = $1`,
      [draftId],
    );
    const row = result.rows[0];
    return row ? mapApproval(row) : null;
  }

  async listForApprover(
    approverId: string,
    role: ApproverRole,
  ): Promise<Approval[]> {
    const status =
      role === "quote_specialist" ? "pending_specialist" : "pending_approver";
    const result = await this.pool.query<ApprovalRow>(
      `SELECT * FROM approvals
       WHERE routed_approver_id = $1 AND status = $2
       ORDER BY created_at, draft_id`,
      [approverId, status],
    );
    return result.rows.map(mapApproval);
  }

  async saveWithAudit(approval: Approval, entry: AuditEntry): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await upsertApproval(client, approval);
      try {
        await insertAudit(client, entry);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "audit write failed";
        throw new AuditWriteError(message);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
