import { z } from "zod";

export const ruleVersionSchema = z
  .object({
    id: z.uuid(),
    version: z.number().int().positive(),
    specialistDiscountPct: z.number().nonnegative(),
    managerDiscountPct: z.number().nonnegative(),
    netTotalLimitUsd: z.number().nonnegative(),
    confidenceMin: z.number().min(0).max(1),
    stockMaxAgeHours: z.number().positive(),
    exportMaxAgeHours: z.number().positive(),
    author: z.string().min(1),
    effectiveAt: z.iso.datetime({ offset: true }),
    createdAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export type RuleVersion = z.infer<typeof ruleVersionSchema>;
