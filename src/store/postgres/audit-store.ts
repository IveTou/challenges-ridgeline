import type pg from "pg";
import { auditEntrySchema, type AuditEntry } from "../../domain/audit.js";
import type { AuditStore } from "../audit-store.js";

export class PostgresAuditStore implements AuditStore {
  constructor(private readonly pool: pg.Pool) {}

  async append(entry: AuditEntry): Promise<void> {
    const parsed = auditEntrySchema.parse(entry);
    await this.pool.query(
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
}
