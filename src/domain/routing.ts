import type { ProcessedResult, RequiredRole } from "./approval.js";
import type { Approver } from "./approver.js";
import type { DraftQuote } from "./draft.js";
import type { RuleVersion } from "./rule.js";

export type ReviewFlag = {
  line: number | null;
  reason: string;
};

export type SpecialistAssignment = {
  requiredRole: "quote_specialist";
  routedApproverId: string;
  backupUsed: boolean;
};

export type PostSpecialistRoute =
  | {
      status: "approved";
      requiredRole: RequiredRole;
      routedApproverId: string;
      backupUsed: boolean;
      routingStatus: "specialist_only";
      nextApproverId: null;
    }
  | {
      status: "pending_approver";
      requiredRole: "regional_manager" | "vp_sales";
      routedApproverId: string;
      backupUsed: boolean;
      routingStatus: "approver_required";
      nextApproverId: string;
    };

export function isOutOfOffice(approver: Approver, onDate: string): boolean {
  if (!approver.outOfOfficeFrom || !approver.outOfOfficeTo) {
    return false;
  }
  return (
    approver.outOfOfficeFrom <= onDate && onDate <= approver.outOfOfficeTo
  );
}

export function resolveApprover(
  approverId: string,
  approvers: Map<string, Approver>,
  onDate: string,
): { routedApproverId: string; backupUsed: boolean } {
  const approver = approvers.get(approverId);
  if (!approver) {
    throw new Error(`approver missing: ${approverId}`);
  }
  if (isOutOfOffice(approver, onDate) && approver.backupApproverId) {
    return { routedApproverId: approver.backupApproverId, backupUsed: true };
  }
  return { routedApproverId: approver.approverId, backupUsed: false };
}

export function assignSpecialist(
  draft: DraftQuote,
  approvers: Map<string, Approver>,
  onDate: string,
): SpecialistAssignment {
  const prepared = approvers.get(draft.preparedBy);
  if (!prepared || prepared.role !== "quote_specialist") {
    throw new Error(`preparer is not a quote specialist: ${draft.preparedBy}`);
  }
  const resolved = resolveApprover(prepared.approverId, approvers, onDate);
  return {
    requiredRole: "quote_specialist",
    routedApproverId: resolved.routedApproverId,
    backupUsed: resolved.backupUsed,
  };
}

export function specialistReviewFlags(
  draft: DraftQuote,
  result: ProcessedResult,
  confidenceMin: number,
): ReviewFlag[] {
  const flags: ReviewFlag[] = [];

  for (const line of draft.lines) {
    if (line.extractionConfidence < confidenceMin) {
      flags.push({
        line: line.line,
        reason: `extraction confidence ${line.extractionConfidence.toFixed(2)}`,
      });
    }
  }

  for (const line of result.lines) {
    if (line.flags.includes("expired_contract")) {
      flags.push({ line: line.line, reason: "expired contract" });
    }
    if (line.flags.includes("part_not_found")) {
      flags.push({ line: line.line, reason: "part not found" });
    }
    if (line.flags.includes("out_of_stock")) {
      flags.push({ line: line.line, reason: "out of stock" });
    }
    if (line.flags.includes("stock_unavailable")) {
      flags.push({
        line: line.line,
        reason: "stock unavailable after retries",
      });
    }
  }

  if (result.flags.includes("stale_stock")) {
    flags.push({ line: null, reason: "stale stock reading" });
  }
  if (result.flags.includes("stale_export")) {
    flags.push({ line: null, reason: "stale reporting export" });
  }
  if (result.flags.includes("stock_unavailable")) {
    const already = flags.some(
      (flag) => flag.reason === "stock unavailable after retries",
    );
    if (!already) {
      flags.push({ line: null, reason: "stock unavailable after retries" });
    }
  }

  return flags;
}

function findRegionalManager(
  region: string,
  approvers: Map<string, Approver>,
): Approver {
  for (const approver of approvers.values()) {
    if (approver.role === "regional_manager" && approver.region === region) {
      return approver;
    }
  }
  throw new Error(`regional manager missing for ${region}`);
}

function findVp(approvers: Map<string, Approver>): Approver {
  for (const approver of approvers.values()) {
    if (approver.role === "vp_sales") {
      return approver;
    }
  }
  throw new Error("VP of Sales missing");
}

export function routeAfterSpecialist(input: {
  result: ProcessedResult;
  rules: RuleVersion;
  customerRegion: string;
  specialistId: string;
  approvers: Map<string, Approver>;
  onDate: string;
}): PostSpecialistRoute {
  const { result, rules } = input;
  const specialistOnly =
    result.effectiveDiscountPct <= rules.specialistDiscountPct &&
    result.netTotalUsd < rules.netTotalLimitUsd;

  if (specialistOnly) {
    return {
      status: "approved",
      requiredRole: "quote_specialist",
      routedApproverId: input.specialistId,
      backupUsed: false,
      routingStatus: "specialist_only",
      nextApproverId: null,
    };
  }

  const needsVp = result.effectiveDiscountPct > rules.managerDiscountPct;
  const owner = needsVp
    ? findVp(input.approvers)
    : findRegionalManager(input.customerRegion, input.approvers);
  const resolved = resolveApprover(
    owner.approverId,
    input.approvers,
    input.onDate,
  );

  return {
    status: "pending_approver",
    requiredRole: needsVp ? "vp_sales" : "regional_manager",
    routedApproverId: resolved.routedApproverId,
    backupUsed: resolved.backupUsed,
    routingStatus: "approver_required",
    nextApproverId: resolved.routedApproverId,
  };
}
