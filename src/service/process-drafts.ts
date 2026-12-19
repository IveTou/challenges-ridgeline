import { randomUUID } from "node:crypto";
import type { ProcessedResult } from "../domain/approval.js";
import { AuditWriteError } from "../domain/errors.js";
import { priceDraft } from "../domain/pricing.js";
import type { AuditStore } from "../store/audit-store.js";
import type { DraftStore } from "../store/draft-store.js";
import type { ReportingStore } from "../store/reporting-store.js";
import type { StockClient } from "../store/stock-client.js";
import {
  writeAuditLog,
  writeTerminalLog,
  type TerminalWriter,
} from "./audit-log.js";

export type ProcessedDraft = {
  draftId: string;
  rfqId: string;
  result: ProcessedResult;
};

export type ProcessDraftsDeps = {
  draftStore: DraftStore;
  reportingStore: ReportingStore;
  stockClient: StockClient;
  auditStore: AuditStore;
  terminal: TerminalWriter;
  nowIso: string;
};

export async function processDrafts(
  deps: ProcessDraftsDeps,
): Promise<ProcessedDraft[]> {
  const drafts = await deps.draftStore.readAll();
  await writeAuditLog(deps.auditStore, deps.terminal, {
    id: randomUUID(),
    actor: "system",
    action: "drafts.read",
    entityType: "draft",
    entityId: null,
    occurredAt: deps.nowIso,
    statusBefore: null,
    statusAfter: "read",
    error: null,
    details: { count: drafts.length },
  });

  const reporting = await deps.reportingStore.load();
  const products = new Map(
    reporting.products.map((product) => [product.partNumber, product]),
  );
  const processed: ProcessedDraft[] = [];

  for (const draft of drafts) {
    try {
      const readings = await deps.stockClient.getStock(
        draft.lines.map((line) => line.partNumber),
      );
      const stock = new Map(
        readings.map((reading) => [reading.partNumber, reading]),
      );

      await writeAuditLog(deps.auditStore, deps.terminal, {
        id: randomUUID(),
        actor: "system",
        action: "stock.check",
        entityType: "draft",
        entityId: draft.draftId,
        occurredAt: deps.nowIso,
        statusBefore: "draft",
        statusAfter: readings.some((reading) => reading.status === "unavailable")
          ? "stock_unavailable"
          : "checked",
        error: null,
        details: {
          parts: readings.map((reading) => ({
            partNumber: reading.partNumber,
            status: reading.status,
          })),
        },
      });

      const result = priceDraft({
        draft,
        products,
        contracts: reporting.contracts,
        stock,
        exportedAt: reporting.exportedAt,
        nowIso: deps.nowIso,
      });

      await writeAuditLog(deps.auditStore, deps.terminal, {
        id: randomUUID(),
        actor: "system",
        action: "draft.price",
        entityType: "draft",
        entityId: draft.draftId,
        occurredAt: deps.nowIso,
        statusBefore: "checked",
        statusAfter: result.flags.includes("stock_unavailable")
          ? "stock_unavailable"
          : "priced",
        error: null,
        details: {
          rfqId: draft.rfqId,
          flags: result.flags,
          netTotalUsd: result.netTotalUsd,
        },
      });

      writeTerminalLog(deps.terminal, `Draft result ${draft.draftId}`, {
        draftId: draft.draftId,
        rfqId: draft.rfqId,
        result,
      });
      processed.push({ draftId: draft.draftId, rfqId: draft.rfqId, result });
    } catch (error) {
      if (error instanceof AuditWriteError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : "draft processing failed";
      await writeAuditLog(deps.auditStore, deps.terminal, {
        id: randomUUID(),
        actor: "system",
        action: "draft.process",
        entityType: "draft",
        entityId: draft.draftId,
        occurredAt: deps.nowIso,
        statusBefore: "draft",
        statusAfter: "failed",
        error: message,
        details: { rfqId: draft.rfqId },
      });
    }
  }

  return processed;
}
