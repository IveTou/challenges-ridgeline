import { z } from "zod";

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const productSchema = z
  .object({
    partNumber: z.string().min(1),
    listPrice: z.number().nonnegative(),
    status: z.string().min(1),
  })
  .strict();

export const customerSchema = z
  .object({
    customerId: z.string().min(1),
    region: z.string().min(1),
    pricingTier: z.string().min(1),
  })
  .strict();

export const contractPriceSchema = z
  .object({
    customerId: z.string().min(1),
    partNumber: z.string().min(1),
    contractPrice: z.number().nonnegative(),
    validFrom: dateOnlySchema,
    validTo: dateOnlySchema,
  })
  .strict();

export const exportMetadataSchema = z
  .object({
    exportedAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export type Product = z.infer<typeof productSchema>;
export type Customer = z.infer<typeof customerSchema>;
export type ContractPrice = z.infer<typeof contractPriceSchema>;
export type ExportMetadata = z.infer<typeof exportMetadataSchema>;
