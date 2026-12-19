import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Approver } from "../domain/approver.js";
import type { AuditEntry } from "../domain/audit.js";
import { AuditWriteError, UnauthorizedError } from "../domain/errors.js";
import type { AuditStore } from "../store/audit-store.js";
import type { ReportingData } from "../store/reporting-store.js";
import { login } from "./auth.js";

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

function memoryAudit(fail = false): { store: AuditStore; entries: AuditEntry[] } {
  const entries: AuditEntry[] = [];
  return {
    entries,
    store: {
      async append(entry) {
        if (fail) {
          throw new Error("audit_log unavailable");
        }
        entries.push(entry);
      },
    },
  };
}

describe("login", () => {
  it("accepts S01 and writes an audit entry", async () => {
    const audit = memoryAudit();
    const approver = await login(
      {
        reportingStore: {
          exists: async () => true,
          load: async () => reporting,
        },
        auditStore: audit.store,
        terminal: () => undefined,
        nowIso: "2026-10-12T09:30:00-05:00",
      },
      "S01",
    );

    assert.equal(approver.approverId, "S01");
    assert.equal(approver.role, "quote_specialist");
    assert.equal(audit.entries[0]?.action, "auth.login");
    assert.equal(audit.entries[0]?.statusAfter, "logged_in");
  });

  it("rejects an unknown approver id", async () => {
    const audit = memoryAudit();
    await assert.rejects(
      () =>
        login(
          {
            reportingStore: {
              exists: async () => true,
              load: async () => reporting,
            },
            auditStore: audit.store,
            terminal: () => undefined,
            nowIso: "2026-10-12T09:30:00-05:00",
          },
          "U99",
        ),
      UnauthorizedError,
    );
    assert.equal(audit.entries[0]?.statusAfter, "rejected");
  });

  it("fails the login when the audit write fails", async () => {
    await assert.rejects(
      () =>
        login(
          {
            reportingStore: {
              exists: async () => true,
              load: async () => reporting,
            },
            auditStore: memoryAudit(true).store,
            terminal: () => undefined,
            nowIso: "2026-10-12T09:30:00-05:00",
          },
          "S01",
        ),
      AuditWriteError,
    );
  });
});
