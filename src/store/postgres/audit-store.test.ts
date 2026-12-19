import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type pg from "pg";
import { createPool } from "./pool.js";
import { migrate } from "./migrate.js";
import { PostgresAuditStore } from "./audit-store.js";

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgres://ridgeline:change-me@localhost:5433/ridgeline";

describe("Postgres migrate and AuditStore", () => {
  let pool: pg.Pool;

  before(async () => {
    pool = createPool(databaseUrl);
    await migrate(pool);
  });

  after(async () => {
    await pool.end();
  });

  it("creates approvals, rule_versions, and audit_log", async () => {
    const result = await pool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('approvals', 'rule_versions', 'audit_log')
       ORDER BY table_name`,
    );
    assert.deepEqual(
      result.rows.map((row) => row.table_name),
      ["approvals", "audit_log", "rule_versions"],
    );
  });

  it("appends who, what, when, and status before and after", async () => {
    const store = new PostgresAuditStore(pool);
    const id = randomUUID();

    await store.append({
      id,
      actor: "system",
      action: "startup.check",
      entityType: "system",
      entityId: null,
      occurredAt: "2026-10-12T09:30:00-05:00",
      statusBefore: "starting",
      statusAfter: "ready",
      error: null,
      details: { check: "stock_api" },
    });

    const result = await pool.query(
      `SELECT actor, action, occurred_at, status_before, status_after, error
       FROM audit_log WHERE id = $1`,
      [id],
    );
    assert.equal(result.rowCount, 1);
    assert.equal(result.rows[0]?.actor, "system");
    assert.equal(result.rows[0]?.action, "startup.check");
    assert.equal(result.rows[0]?.status_before, "starting");
    assert.equal(result.rows[0]?.status_after, "ready");
    assert.equal(result.rows[0]?.error, null);
  });

  it("appends an error entry", async () => {
    const store = new PostgresAuditStore(pool);
    const id = randomUUID();
    await store.append({
      id,
      actor: "system",
      action: "startup.check",
      entityType: "system",
      entityId: null,
      occurredAt: "2026-10-12T09:30:00-05:00",
      statusBefore: "starting",
      statusAfter: "failed",
      error: "stock API unavailable",
      details: { check: "stock_api" },
    });

    const result = await pool.query(
      `SELECT status_after, error FROM audit_log WHERE id = $1`,
      [id],
    );
    assert.equal(result.rows[0]?.status_after, "failed");
    assert.equal(result.rows[0]?.error, "stock API unavailable");
  });
});
