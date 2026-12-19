import { z } from "zod";

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const approverRoleSchema = z.enum([
  "quote_specialist",
  "regional_manager",
  "sales_operations_director",
  "vp_sales",
]);

export const approverSchema = z
  .object({
    approverId: z.string().min(1),
    name: z.string().min(1),
    role: approverRoleSchema,
    region: z.string().min(1),
    backupApproverId: z.string().min(1).nullable(),
    outOfOfficeFrom: dateOnlySchema.nullable(),
    outOfOfficeTo: dateOnlySchema.nullable(),
  })
  .strict();

export type ApproverRole = z.infer<typeof approverRoleSchema>;
export type Approver = z.infer<typeof approverSchema>;
