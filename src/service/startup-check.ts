import { randomUUID } from "node:crypto";
import type { AuditStore } from "../store/audit-store.js";
import type { DraftStore } from "../store/draft-store.js";
import type { ReportingStore } from "../store/reporting-store.js";
import type { StockClient } from "../store/stock-client.js";
import { writeAuditLog, type TerminalWriter } from "./audit-log.js";

export type StartupCheckDeps = {
  stockClient: StockClient;
  reportingStore: ReportingStore;
  draftStore: DraftStore;
  auditStore: AuditStore;
  terminal: TerminalWriter;
  nowIso: string;
};

export async function runStartupCheck(
  deps: StartupCheckDeps,
): Promise<boolean> {
  const stockOk = await deps.stockClient.health();
  const reportingOk = await deps.reportingStore.exists();
  const draftsOk = await deps.draftStore.exists();
  const ok = stockOk && reportingOk && draftsOk;

  await writeAuditLog(deps.auditStore, deps.terminal, {
    id: randomUUID(),
    actor: "system",
    action: "startup.check",
    entityType: "system",
    entityId: null,
    occurredAt: deps.nowIso,
    statusBefore: "starting",
    statusAfter: ok ? "ready" : "failed",
    error: ok
      ? null
      : [
          stockOk ? null : "stock API unavailable",
          reportingOk ? null : "reporting data missing",
          draftsOk ? null : "draft_quotes.json missing",
        ]
          .filter(Boolean)
          .join("; "),
    details: { stockOk, reportingOk, draftsOk },
  });

  return ok;
}
