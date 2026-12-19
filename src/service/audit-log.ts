import { auditEntrySchema, type AuditEntry } from "../domain/audit.js";
import { AuditWriteError } from "../domain/errors.js";
import type { AuditStore } from "../store/audit-store.js";

export type TerminalWriter = (line: string) => void;

export function terminalTitleForAudit(entry: AuditEntry): string {
  const draft = entry.entityId ? ` ${entry.entityId}` : "";

  switch (entry.action) {
    case "startup.check":
      return entry.statusAfter === "ready"
        ? "Startup check passed"
        : "Startup check failed";
    case "drafts.read":
      return "Drafts read";
    case "stock.check":
      return entry.statusAfter === "stock_unavailable"
        ? `Stock unavailable${draft}`
        : `Stock check${draft}`;
    case "draft.price":
      return entry.statusAfter === "stock_unavailable"
        ? `Draft priced with unavailable stock${draft}`
        : `Draft priced${draft}`;
    case "draft.process":
      return `Draft processing failed${draft}`;
    case "draft.duplicate":
      return `Duplicate draft${draft}`;
    case "draft.route":
      return `Draft routed${draft}`;
    case "approval.save":
      return `Approval saved${draft}`;
    case "approval.skip":
      return `Approval already saved${draft}`;
    case "routing.write":
      return "Routing results written";
    case "auth.login":
      return entry.statusAfter === "logged_in"
        ? `Login ${entry.actor}`
        : `Login rejected ${entry.actor}`;
    case "approval.list":
      return `Approvals listed ${entry.actor}`;
    case "approval.approve":
      return `Approval approved${draft}`;
    case "approval.reject":
      return `Approval rejected${draft}`;
    case "startup.error":
      return "Startup error";
    default:
      return entry.action;
  }
}

export function writeTerminalLog(
  terminal: TerminalWriter,
  title: string,
  payload: unknown,
): void {
  terminal(title);
  terminal(JSON.stringify(payload));
}

export async function writeAuditLog(
  store: AuditStore,
  terminal: TerminalWriter,
  entry: AuditEntry,
): Promise<void> {
  const parsed = auditEntrySchema.parse(entry);
  writeTerminalLog(terminal, terminalTitleForAudit(parsed), parsed);
  try {
    await store.append(parsed);
  } catch (error) {
    const message = error instanceof Error ? error.message : "audit write failed";
    throw new AuditWriteError(message);
  }
}
