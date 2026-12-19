import { z } from "zod";

export const draftLineSchema = z
  .object({
    line: z.number().int().positive(),
    partNumber: z.string().min(1),
    description: z.string().min(1),
    quantity: z.number().positive(),
    unit: z.string().min(1),
    extractionConfidence: z.number().min(0).max(1),
  })
  .strict();

export const draftQuoteSchema = z
  .object({
    draftId: z.string().min(1),
    rfqId: z.string().min(1),
    customerId: z.string().min(1),
    createdAt: z.iso.datetime({ offset: true }),
    preparedBy: z.string().min(1),
    proposedDiscountPct: z.number().nonnegative(),
    lines: z.array(draftLineSchema).min(1),
  })
  .strict();

export const draftQuotesFileSchema = z
  .object({
    drafts: z.array(draftQuoteSchema),
  })
  .strict();

export type DraftLine = z.infer<typeof draftLineSchema>;
export type DraftQuote = z.infer<typeof draftQuoteSchema>;
export type DraftQuotesFile = z.infer<typeof draftQuotesFileSchema>;
