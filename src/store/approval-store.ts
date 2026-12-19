import type { Approval } from "../domain/approval.js";
import type { ApproverRole } from "../domain/approver.js";
import type { AuditEntry } from "../domain/audit.js";

export interface ApprovalStore {
  save(approval: Approval): Promise<void>;
  getByDraftId(draftId: string): Promise<Approval | null>;
  saveWithAudit(approval: Approval, entry: AuditEntry): Promise<void>;
  listForApprover(
    approverId: string,
    role: ApproverRole,
  ): Promise<Approval[]>;
}
