import { z } from "zod";

export const stockStatusSchema = z.enum(["ok", "not_found", "unavailable"]);

export const stockReadingSchema = z
  .object({
    partNumber: z.string().min(1),
    warehouses: z.record(z.string(), z.number().nonnegative()),
    asOf: z.iso.datetime({ offset: true }).nullable(),
    status: stockStatusSchema,
  })
  .strict();

export const stockHealthSchema = z
  .object({
    status: z.literal("ok"),
  })
  .strict();

export type StockStatus = z.infer<typeof stockStatusSchema>;
export type StockReading = z.infer<typeof stockReadingSchema>;
