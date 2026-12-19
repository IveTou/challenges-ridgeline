import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditEntry } from "../domain/audit.js";
import { AuditWriteError } from "../domain/errors.js";
import type { AuditStore } from "../store/audit-store.js";
import { terminalTitleForAudit, writeAuditLog } from "./audit-log.js";

const entry: AuditEntry = {
  id: "33333333-3333-4333-8333-333333333333",
  actor: "system",
  action: "startup.check",
  entityType: "system",
  entityId: null,
  occurredAt: "2026-10-12T09:30:00-05:00",
  statusBefore: "starting",
  statusAfter: "ready",
  error: null,
  details: { check: "stock_api" },
};

describe("writeAuditLog", () => {
  it("writes the same structured record to the terminal and the store", async () => {
    const lines: string[] = [];
    const stored: AuditEntry[] = [];
    const store: AuditStore = {
      async append(item) {
        stored.push(item);
      },
    };

    await writeAuditLog(store, (line) => lines.push(line), entry);

    assert.equal(lines.length, 2);
    assert.equal(lines[0], "Startup check passed");
    assert.deepEqual(JSON.parse(lines[1] ?? ""), entry);
    assert.deepEqual(stored, [entry]);
  });

  it("titles stock and pricing logs with the draft id", () => {
    assert.equal(
      terminalTitleForAudit({
        ...entry,
        action: "stock.check",
        entityType: "draft",
        entityId: "DQ-24101",
        statusAfter: "checked",
      }),
      "Stock check DQ-24101",
    );
    assert.equal(
      terminalTitleForAudit({
        ...entry,
        action: "draft.price",
        entityType: "draft",
        entityId: "DQ-24103",
        statusAfter: "priced",
      }),
      "Draft priced DQ-24103",
    );
  });

  it("fails the action when the audit store write fails", async () => {
    const store: AuditStore = {
      async append() {
        throw new Error("audit_log unavailable");
      },
    };

    await assert.rejects(
      () => writeAuditLog(store, () => undefined, entry),
      AuditWriteError,
    );
  });
});
