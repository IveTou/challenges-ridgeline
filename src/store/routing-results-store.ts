import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  routingResultSchema,
  type RoutingResult,
} from "../domain/routing-result.js";

export interface RoutingResultsStore {
  write(results: RoutingResult[]): Promise<void>;
}

export class FileRoutingResultsStore implements RoutingResultsStore {
  constructor(private readonly filePath: string) {}

  async write(results: RoutingResult[]): Promise<void> {
    const parsed = results.map((result) => routingResultSchema.parse(result));
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const payload = parsed.map((result) => ({
      draft_id: result.draftId,
      status: result.status,
      net_total: result.netTotal,
      effective_discount_pct: result.effectiveDiscountPct,
      approver_id: result.approverId,
      specialist_review_flags: result.specialistReviewFlags,
      duplicate_of: result.duplicateOf,
    }));
    await writeFile(this.filePath, `${JSON.stringify(payload, null, 2)}\n`);
  }
}
