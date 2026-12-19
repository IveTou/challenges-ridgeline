import type { DraftQuote } from "./draft.js";
import { hoursBetween } from "./pricing.js";

export const DUPLICATE_WINDOW_HOURS = 24;

export function lineSignature(draft: DraftQuote): string {
  return draft.lines
    .map((line) => `${line.partNumber}:${line.quantity}`)
    .sort()
    .join("|");
}

export function findDuplicateOf(
  draft: DraftQuote,
  earlierDrafts: DraftQuote[],
): DraftQuote | null {
  const signature = lineSignature(draft);

  for (const earlier of earlierDrafts) {
    if (earlier.draftId === draft.draftId) {
      continue;
    }
    if (earlier.rfqId !== draft.rfqId) {
      continue;
    }
    if (lineSignature(earlier) !== signature) {
      continue;
    }
    const hours = hoursBetween(earlier.createdAt, draft.createdAt);
    if (hours >= 0 && hours <= DUPLICATE_WINDOW_HOURS) {
      return earlier;
    }
  }

  return null;
}
