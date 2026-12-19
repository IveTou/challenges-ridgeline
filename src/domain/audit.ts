import { z } from "zod";

export const auditEntrySchema = z
  .object({
    id: z.uuid(),
    actor: z.string().min(1),
    action: z.string().min(1),
    entityType: z.string().min(1),
    entityId: z.string().min(1).nullable(),
    occurredAt: z.iso.datetime({ offset: true }),
    statusBefore: z.string().nullable(),
    statusAfter: z.string().nullable(),
    error: z.string().nullable(),
    details: z.record(z.string(), z.unknown()),
  })
  .strict();

export type AuditEntry = z.infer<typeof auditEntrySchema>;
