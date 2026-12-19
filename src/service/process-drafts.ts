import { randomUUID } from "node:crypto";
import type { Approval, ProcessedResult } from "../domain/approval.js";
import type { Approver } from "../domain/approver.js";
import { findDuplicateOf } from "../domain/duplicate.js";
import { AuditWriteError } from "../domain/errors.js";
import { priceDraft, processingDate } from "../domain/pricing.js";
import {
  assignSpecialist,
  routeAfterSpecialist,
  specialistReviewFlags,
} from "../domain/routing.js";
import type { RoutingResult } from "../domain/routing-result.js";
import type { ApprovalStore } from "../store/approval-store.js";
import type { AuditStore } from "../store/audit-store.js";
import type { DraftStore } from "../store/draft-store.js";
import type { ReportingStore } from "../store/reporting-store.js";
import type { RoutingResultsStore } from "../store/routing-results-store.js";
import type { RuleStore } from "../store/rule-store.js";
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
  approvalStore: ApprovalStore;
  ruleStore: RuleStore;
  routingResultsStore: RoutingResultsStore;
  terminal: TerminalWriter;
  nowIso: string;
};

function roundPct(value: number): number {
  return Math.round(value * 100) / 100;
}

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
  const rules = await deps.ruleStore.current();
  const products = new Map(
    reporting.products.map((product) => [product.partNumber, product]),
  );
  const customers = new Map(
    reporting.customers.map((customer) => [customer.customerId, customer]),
  );
  const approvers = new Map<string, Approver>(
    reporting.approvers.map((approver) => [approver.approverId, approver]),
  );
  const onDate = processingDate(deps.nowIso);
  const processed: ProcessedDraft[] = [];
  const seen: typeof drafts = [];
  const routingResults: RoutingResult[] = [];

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

      const customer = customers.get(draft.customerId);
      if (!customer) {
        throw new Error(`customer missing: ${draft.customerId}`);
      }

      const assignment = assignSpecialist(draft, approvers, onDate);
      const postSpecialist = routeAfterSpecialist({
        result,
        rules,
        customerRegion: customer.region,
        specialistId: assignment.routedApproverId,
        approvers,
        onDate,
      });
      const reviewFlags = specialistReviewFlags(
        draft,
        result,
        rules.confidenceMin,
      );
      const duplicate = findDuplicateOf(draft, seen);
      seen.push(draft);

      const routingResult: RoutingResult = {
        draftId: draft.draftId,
        status: duplicate ? "duplicate" : postSpecialist.routingStatus,
        netTotal: result.netTotalUsd,
        effectiveDiscountPct: roundPct(result.effectiveDiscountPct),
        approverId: duplicate ? null : postSpecialist.nextApproverId,
        specialistReviewFlags: reviewFlags,
        duplicateOf: duplicate?.draftId ?? null,
      };

      if (duplicate) {
        await writeAuditLog(deps.auditStore, deps.terminal, {
          id: randomUUID(),
          actor: "system",
          action: "draft.duplicate",
          entityType: "draft",
          entityId: draft.draftId,
          occurredAt: deps.nowIso,
          statusBefore: "priced",
          statusAfter: "duplicate",
          error: null,
          details: {
            rfqId: draft.rfqId,
            duplicateOf: duplicate.draftId,
          },
        });
        routingResults.push(routingResult);
        continue;
      }

      const existing = await deps.approvalStore.getByDraftId(draft.draftId);
      if (existing) {
        await writeAuditLog(deps.auditStore, deps.terminal, {
          id: randomUUID(),
          actor: "system",
          action: "approval.skip",
          entityType: "approval",
          entityId: draft.draftId,
          occurredAt: deps.nowIso,
          statusBefore: existing.status,
          statusAfter: existing.status,
          error: null,
          details: { rfqId: draft.rfqId },
        });
        routingResults.push(routingResult);
        continue;
      }

      const approval: Approval = {
        id: randomUUID(),
        draftId: draft.draftId,
        rfqId: draft.rfqId,
        status: "pending_specialist",
        requiredRole: assignment.requiredRole,
        routedApproverId: assignment.routedApproverId,
        backupUsed: assignment.backupUsed,
        processedResult: result,
        decidedBy: null,
        decidedAt: null,
        createdAt: deps.nowIso,
        updatedAt: deps.nowIso,
      };

      const auditEntry = {
        id: randomUUID(),
        actor: "system",
        action: "approval.save",
        entityType: "approval",
        entityId: draft.draftId,
        occurredAt: deps.nowIso,
        statusBefore: "priced",
        statusAfter: "pending_specialist",
        error: null,
        details: {
          rfqId: draft.rfqId,
          routedApproverId: assignment.routedApproverId,
          backupUsed: assignment.backupUsed,
          nextApproverId: postSpecialist.nextApproverId,
          requiredRole: postSpecialist.requiredRole,
          routingStatus: postSpecialist.routingStatus,
          postSpecialistBackupUsed: postSpecialist.backupUsed,
          ruleVersion: rules.version,
        },
      };

      writeTerminalLog(deps.terminal, `Approval saved ${draft.draftId}`, auditEntry);
      await deps.approvalStore.saveWithAudit(approval, auditEntry);

      await writeAuditLog(deps.auditStore, deps.terminal, {
        id: randomUUID(),
        actor: "system",
        action: "draft.route",
        entityType: "draft",
        entityId: draft.draftId,
        occurredAt: deps.nowIso,
        statusBefore: "pending_specialist",
        statusAfter: postSpecialist.routingStatus,
        error: null,
        details: {
          specialistId: assignment.routedApproverId,
          approverId: postSpecialist.nextApproverId,
          requiredRole: postSpecialist.requiredRole,
          backupUsed: postSpecialist.backupUsed,
          customerRegion: customer.region,
        },
      });

      routingResults.push(routingResult);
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

  await deps.routingResultsStore.write(routingResults);
  await writeAuditLog(deps.auditStore, deps.terminal, {
    id: randomUUID(),
    actor: "system",
    action: "routing.write",
    entityType: "routing_results",
    entityId: null,
    occurredAt: deps.nowIso,
    statusBefore: null,
    statusAfter: "written",
    error: null,
    details: { count: routingResults.length },
  });

  return processed;
}
