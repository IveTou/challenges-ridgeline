import { randomUUID } from "node:crypto";
import type { Approval } from "../domain/approval.js";
import type { Approver } from "../domain/approver.js";
import {
  ForbiddenError,
  NotFoundError,
} from "../domain/errors.js";
import { processingDate } from "../domain/pricing.js";
import { routeAfterSpecialist } from "../domain/routing.js";
import type { ApprovalStore } from "../store/approval-store.js";
import type { AuditStore } from "../store/audit-store.js";
import type { DraftStore } from "../store/draft-store.js";
import type { ReportingStore } from "../store/reporting-store.js";
import type { RuleStore } from "../store/rule-store.js";
import { writeAuditLog, writeTerminalLog, type TerminalWriter } from "./audit-log.js";
import { requireApprover } from "./auth.js";

export type ApprovalQueueDeps = {
  reportingStore: ReportingStore;
  draftStore: DraftStore;
  approvalStore: ApprovalStore;
  ruleStore: RuleStore;
  auditStore: AuditStore;
  terminal: TerminalWriter;
  nowIso: string;
};

async function loadActor(
  deps: ApprovalQueueDeps,
  approverId: string,
): Promise<Approver> {
  return requireApprover(deps.reportingStore, approverId);
}

async function loadApproval(
  deps: ApprovalQueueDeps,
  draftId: string,
): Promise<Approval> {
  const approval = await deps.approvalStore.getByDraftId(draftId);
  if (!approval) {
    throw new NotFoundError(`approval not found: ${draftId}`);
  }
  return approval;
}

function assertRoutedActor(approval: Approval, actor: Approver): void {
  if (approval.routedApproverId !== actor.approverId) {
    throw new ForbiddenError(
      `${actor.approverId} is not the routed approver for ${approval.draftId}`,
    );
  }
  if (
    approval.status !== "pending_specialist" &&
    approval.status !== "pending_approver"
  ) {
    throw new ForbiddenError(
      `${approval.draftId} is not waiting for ${actor.approverId}`,
    );
  }
}

export async function listApprovals(
  deps: ApprovalQueueDeps,
  approverId: string,
): Promise<Approval[]> {
  const actor = await loadActor(deps, approverId);
  const approvals = await deps.approvalStore.listForApprover(
    actor.approverId,
    actor.role,
  );
  await writeAuditLog(deps.auditStore, deps.terminal, {
    id: randomUUID(),
    actor: actor.approverId,
    action: "approval.list",
    entityType: "approval",
    entityId: null,
    occurredAt: deps.nowIso,
    statusBefore: null,
    statusAfter: "listed",
    error: null,
    details: { count: approvals.length, role: actor.role },
  });
  return approvals;
}

export async function approveDraft(
  deps: ApprovalQueueDeps,
  approverId: string,
  draftId: string,
): Promise<Approval> {
  const actor = await loadActor(deps, approverId);
  const current = await loadApproval(deps, draftId);
  assertRoutedActor(current, actor);

  let next: Approval;
  if (current.status === "pending_specialist") {
    const drafts = await deps.draftStore.readAll();
    const draft = drafts.find((row) => row.draftId === draftId);
    if (!draft) {
      throw new NotFoundError(`draft not found: ${draftId}`);
    }
    const reporting = await deps.reportingStore.load();
    const customer = reporting.customers.find(
      (row) => row.customerId === draft.customerId,
    );
    if (!customer) {
      throw new NotFoundError(`customer not found: ${draft.customerId}`);
    }
    const rules = await deps.ruleStore.current();
    const route = routeAfterSpecialist({
      result: current.processedResult,
      rules,
      customerRegion: customer.region,
      specialistId: actor.approverId,
      approvers: new Map(
        reporting.approvers.map((approver) => [approver.approverId, approver]),
      ),
      onDate: processingDate(deps.nowIso),
    });

    next = {
      ...current,
      status: route.status,
      requiredRole: route.requiredRole,
      routedApproverId: route.routedApproverId,
      backupUsed: route.backupUsed,
      decidedBy: route.status === "approved" ? actor.approverId : null,
      decidedAt: route.status === "approved" ? deps.nowIso : null,
      updatedAt: deps.nowIso,
    };
  } else {
    next = {
      ...current,
      status: "approved",
      decidedBy: actor.approverId,
      decidedAt: deps.nowIso,
      updatedAt: deps.nowIso,
    };
  }

  const auditEntry = {
    id: randomUUID(),
    actor: actor.approverId,
    action: "approval.approve",
    entityType: "approval",
    entityId: draftId,
    occurredAt: deps.nowIso,
    statusBefore: current.status,
    statusAfter: next.status,
    error: null,
    details: {
      routedApproverId: next.routedApproverId,
      requiredRole: next.requiredRole,
      backupUsed: next.backupUsed,
    },
  };
  writeTerminalLog(deps.terminal, `Approval approved ${draftId}`, auditEntry);
  await deps.approvalStore.saveWithAudit(next, auditEntry);
  return next;
}

export async function rejectDraft(
  deps: ApprovalQueueDeps,
  approverId: string,
  draftId: string,
): Promise<Approval> {
  const actor = await loadActor(deps, approverId);
  const current = await loadApproval(deps, draftId);
  assertRoutedActor(current, actor);

  const next: Approval = {
    ...current,
    status: "rejected",
    decidedBy: actor.approverId,
    decidedAt: deps.nowIso,
    updatedAt: deps.nowIso,
  };
  const auditEntry = {
    id: randomUUID(),
    actor: actor.approverId,
    action: "approval.reject",
    entityType: "approval",
    entityId: draftId,
    occurredAt: deps.nowIso,
    statusBefore: current.status,
    statusAfter: "rejected",
    error: null,
    details: { decidedBy: actor.approverId },
  };
  writeTerminalLog(deps.terminal, `Approval rejected ${draftId}`, auditEntry);
  await deps.approvalStore.saveWithAudit(next, auditEntry);
  return next;
}
