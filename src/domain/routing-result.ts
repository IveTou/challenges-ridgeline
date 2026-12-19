import { z } from "zod";

export const routingResultStatusSchema = z.enum([
  "specialist_only",
  "approver_required",
  "duplicate",
]);

export const specialistReviewFlagSchema = z
  .object({
    line: z.number().int().positive().nullable(),
    reason: z.string().min(1),
  })
  .strict();

export const routingResultSchema = z
  .object({
    draftId: z.string().min(1),
    status: routingResultStatusSchema,
    netTotal: z.number().nullable(),
    effectiveDiscountPct: z.number().nullable(),
    approverId: z.string().min(1).nullable(),
    specialistReviewFlags: z.array(specialistReviewFlagSchema),
    duplicateOf: z.string().min(1).nullable(),
  })
  .strict();

export type RoutingResultStatus = z.infer<typeof routingResultStatusSchema>;
export type SpecialistReviewFlag = z.infer<typeof specialistReviewFlagSchema>;
export type RoutingResult = z.infer<typeof routingResultSchema>;
