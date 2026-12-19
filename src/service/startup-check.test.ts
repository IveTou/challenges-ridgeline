import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditEntry } from "../domain/audit.js";
import type { AuditStore } from "../store/audit-store.js";
import type { DraftStore } from "../store/draft-store.js";
import type { ReportingStore } from "../store/reporting-store.js";
import type { StockClient } from "../store/stock-client.js";
import { runStartupCheck } from "./startup-check.js";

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

describe("runStartupCheck", () => {
  it("passes when stock, reporting, and drafts are available", async () => {
    const audit = memoryAudit();
    const ok = await runStartupCheck({
      stockClient: {
        health: async () => true,
        getStock: async () => [],
      },
      reportingStore: {
        exists: async () => true,
        load: async () => {
          throw new Error("should not load");
        },
      },
      draftStore: {
        exists: async () => true,
        readAll: async () => {
          throw new Error("should not read drafts");
        },
      },
      auditStore: audit.store,
      terminal: () => undefined,
      nowIso: "2026-10-12T09:30:00-05:00",
    });
    assert.equal(ok, true);
    assert.equal(audit.entries[0]?.statusAfter, "ready");
  });

  it("fails and does not read drafts when a resource is missing", async () => {
    const cases: Array<{
      stock: boolean;
      reporting: boolean;
      drafts: boolean;
    }> = [
      { stock: false, reporting: true, drafts: true },
      { stock: true, reporting: false, drafts: true },
      { stock: true, reporting: true, drafts: false },
    ];

    for (const current of cases) {
      let draftsRead = 0;
      const audit = memoryAudit();
      const draftStore: DraftStore = {
        exists: async () => current.drafts,
        readAll: async () => {
          draftsRead += 1;
          return [];
        },
      };
      const reportingStore: ReportingStore = {
        exists: async () => current.reporting,
        load: async () => {
          throw new Error("unused");
        },
      };
      const stockClient: StockClient = {
        health: async () => current.stock,
        getStock: async () => [],
      };

      const ok = await runStartupCheck({
        stockClient,
        reportingStore,
        draftStore,
        auditStore: audit.store,
        terminal: () => undefined,
        nowIso: "2026-10-12T09:30:00-05:00",
      });

      assert.equal(ok, false);
      assert.equal(draftsRead, 0);
      assert.equal(audit.entries[0]?.statusAfter, "failed");
    }
  });
});
