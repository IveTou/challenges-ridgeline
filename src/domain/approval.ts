import { z } from "zod";

export const approvalStatusSchema = z.enum([
  "pending_specialist",
  "pending_approver",
  "approved",
  "rejected",
]);

export const requiredRoleSchema = z.enum([
  "quote_specialist",
  "regional_manager",
  "vp_sales",
]);

export const processedResultLineSchema = z
  .object({
    line: z.number().int().positive(),
    partNumber: z.string().min(1),
    unitPriceUsd: z.number().nonnegative(),
    priceSource: z.enum(["contract", "list"]),
    flags: z.array(z.string()),
    stockStatus: z.string().min(1),
  })
  .strict();

export const processedResultSchema = z
  .object({
    netTotalUsd: z.number().nonnegative(),
    listTotalUsd: z.number().nonnegative(),
    effectiveDiscountPct: z.number(),
    flags: z.array(z.string()),
    lines: z.array(processedResultLineSchema),
  })
  .strict();

export const approvalSchema = z
  .object({
    id: z.uuid(),
    draftId: z.string().min(1),
    rfqId: z.string().min(1),
    status: approvalStatusSchema,
    requiredRole: requiredRoleSchema,
    routedApproverId: z.string().min(1),
    backupUsed: z.boolean(),
    processedResult: processedResultSchema,
    decidedBy: z.string().min(1).nullable(),
    decidedAt: z.iso.datetime({ offset: true }).nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export type ApprovalStatus = z.infer<typeof approvalStatusSchema>;
export type RequiredRole = z.infer<typeof requiredRoleSchema>;
export type ProcessedResult = z.infer<typeof processedResultSchema>;
export type Approval = z.infer<typeof approvalSchema>;
