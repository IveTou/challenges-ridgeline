import { randomUUID } from "node:crypto";
import type { Approver } from "../domain/approver.js";
import { UnauthorizedError } from "../domain/errors.js";
import type { AuditStore } from "../store/audit-store.js";
import type { ReportingStore } from "../store/reporting-store.js";
import { writeAuditLog, type TerminalWriter } from "./audit-log.js";

export type AuthDeps = {
  reportingStore: ReportingStore;
  auditStore: AuditStore;
  terminal: TerminalWriter;
  nowIso: string;
};

export async function requireApprover(
  reportingStore: ReportingStore,
  approverId: string | undefined,
): Promise<Approver> {
  if (!approverId) {
    throw new UnauthorizedError("approver id is required");
  }

  const reporting = await reportingStore.load();
  const approver = reporting.approvers.find(
    (row) => row.approverId === approverId,
  );
  if (!approver) {
    throw new UnauthorizedError(`unknown approver: ${approverId}`);
  }
  return approver;
}

export async function login(
  deps: AuthDeps,
  approverId: string,
): Promise<Approver> {
  try {
    const approver = await requireApprover(deps.reportingStore, approverId);
    await writeAuditLog(deps.auditStore, deps.terminal, {
      id: randomUUID(),
      actor: approver.approverId,
      action: "auth.login",
      entityType: "approver",
      entityId: approver.approverId,
      occurredAt: deps.nowIso,
      statusBefore: null,
      statusAfter: "logged_in",
      error: null,
      details: { role: approver.role, region: approver.region },
    });
    return approver;
  } catch (error) {
    const message = error instanceof Error ? error.message : "login failed";
    if (!(error instanceof UnauthorizedError)) {
      throw error;
    }
    await writeAuditLog(deps.auditStore, deps.terminal, {
      id: randomUUID(),
      actor: approverId || "unknown",
      action: "auth.login",
      entityType: "approver",
      entityId: approverId || null,
      occurredAt: deps.nowIso,
      statusBefore: null,
      statusAfter: "rejected",
      error: message,
      details: {},
    });
    throw error;
  }
}
