import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
  draftQuoteSchema,
  type DraftQuote,
} from "../domain/draft.js";
import { InvalidInputError } from "../domain/errors.js";

const rawDraftFileSchema = z.object({
  drafts: z.array(
    z.object({
      draft_id: z.string(),
      rfq_id: z.string(),
      customer_id: z.string(),
      created_at: z.string(),
      prepared_by: z.string(),
      proposed_discount_pct: z.number(),
      lines: z.array(
        z.object({
          line: z.number(),
          part_number: z.string(),
          description: z.string(),
          quantity: z.number(),
          unit: z.string(),
          extraction_confidence: z.number(),
        }),
      ),
    }),
  ),
});

export interface DraftStore {
  exists(): Promise<boolean>;
  readAll(): Promise<DraftQuote[]>;
}

export class FileDraftStore implements DraftStore {
  constructor(private readonly filePath: string) {}

  async exists(): Promise<boolean> {
    try {
      await readFile(this.filePath);
      return true;
    } catch {
      return false;
    }
  }

  async readAll(): Promise<DraftQuote[]> {
    const raw = JSON.parse(await readFile(this.filePath, "utf8")) as unknown;
    const parsed = rawDraftFileSchema.safeParse(raw);
    if (!parsed.success) {
      throw new InvalidInputError("draft_quotes.json is invalid");
    }

    return parsed.data.drafts.map((draft) =>
      draftQuoteSchema.parse({
        draftId: draft.draft_id,
        rfqId: draft.rfq_id,
        customerId: draft.customer_id,
        createdAt: draft.created_at,
        preparedBy: draft.prepared_by,
        proposedDiscountPct: draft.proposed_discount_pct,
        lines: draft.lines.map((line) => ({
          line: line.line,
          partNumber: line.part_number,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          extractionConfidence: line.extraction_confidence,
        })),
      }),
    );
  }
}
