import type { ProcessedResult } from "./approval.js";
import type { DraftQuote } from "./draft.js";
import type { ContractPrice, Product } from "./reporting.js";
import type { StockReading } from "./stock.js";

export const EXPORT_MAX_AGE_HOURS = 36;
export const STOCK_MAX_AGE_HOURS = 24;

export type PriceSelection = {
  unitPriceUsd: number;
  priceSource: "contract" | "list";
  flags: string[];
};

export function processingDate(nowIso: string): string {
  return nowIso.slice(0, 10);
}

export function selectLinePrice(
  listPrice: number,
  contract: ContractPrice | undefined,
  onDate: string,
): PriceSelection {
  if (!contract) {
    return { unitPriceUsd: listPrice, priceSource: "list", flags: [] };
  }

  const valid = contract.validFrom <= onDate && onDate <= contract.validTo;
  if (valid) {
    return {
      unitPriceUsd: contract.contractPrice,
      priceSource: "contract",
      flags: [],
    };
  }

  const flags = contract.validTo < onDate ? ["expired_contract"] : [];
  return { unitPriceUsd: listPrice, priceSource: "list", flags };
}

export function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function applyDiscount(amount: number, discountPct: number): number {
  return roundMoney(amount * (1 - discountPct / 100));
}

export function effectiveDiscountPct(
  netTotalUsd: number,
  listTotalUsd: number,
): number {
  if (listTotalUsd === 0) {
    return 0;
  }
  return roundMoney((1 - netTotalUsd / listTotalUsd) * 100);
}

export function hoursBetween(earlierIso: string, laterIso: string): number {
  return (Date.parse(laterIso) - Date.parse(earlierIso)) / 3_600_000;
}

export function stockLineResult(reading: StockReading): {
  stockStatus: string;
  flags: string[];
} {
  if (reading.status === "unavailable") {
    return { stockStatus: "unavailable", flags: ["stock_unavailable"] };
  }
  if (reading.status === "not_found") {
    return { stockStatus: "not_found", flags: ["part_not_found"] };
  }

  const total = Object.values(reading.warehouses).reduce(
    (sum, quantity) => sum + quantity,
    0,
  );
  if (total === 0) {
    return { stockStatus: "out_of_stock", flags: ["out_of_stock"] };
  }
  return { stockStatus: "available", flags: [] };
}

export function priceDraft(input: {
  draft: DraftQuote;
  products: Map<string, Product>;
  contracts: ContractPrice[];
  stock: Map<string, StockReading>;
  exportedAt: string;
  nowIso: string;
}): ProcessedResult {
  const onDate = processingDate(input.nowIso);
  const quoteFlags = new Set<string>();

  if (hoursBetween(input.exportedAt, input.nowIso) > EXPORT_MAX_AGE_HOURS) {
    quoteFlags.add("stale_export");
  }

  let netTotalUsd = 0;
  let listTotalUsd = 0;

  const lines = input.draft.lines.map((line) => {
    const product = input.products.get(line.partNumber);
    if (!product) {
      throw new Error(`list price missing for ${line.partNumber}`);
    }

    const contract = input.contracts.find(
      (row) =>
        row.customerId === input.draft.customerId &&
        row.partNumber === line.partNumber,
    );
    const price = selectLinePrice(product.listPrice, contract, onDate);
    const reading = input.stock.get(line.partNumber) ?? {
      partNumber: line.partNumber,
      warehouses: {},
      asOf: null,
      status: "unavailable" as const,
    };
    const stock = stockLineResult(reading);

    if (
      reading.status === "ok" &&
      reading.asOf &&
      hoursBetween(reading.asOf, input.nowIso) > STOCK_MAX_AGE_HOURS
    ) {
      quoteFlags.add("stale_stock");
    }

    for (const flag of price.flags) {
      quoteFlags.add(flag);
    }
    for (const flag of stock.flags) {
      quoteFlags.add(flag);
    }

    const lineNet = applyDiscount(
      price.unitPriceUsd * line.quantity,
      input.draft.proposedDiscountPct,
    );
    netTotalUsd += lineNet;
    listTotalUsd += product.listPrice * line.quantity;

    return {
      line: line.line,
      partNumber: line.partNumber,
      unitPriceUsd: price.unitPriceUsd,
      priceSource: price.priceSource,
      flags: [...price.flags, ...stock.flags],
      stockStatus: stock.stockStatus,
    };
  });

  netTotalUsd = roundMoney(netTotalUsd);
  listTotalUsd = roundMoney(listTotalUsd);

  return {
    netTotalUsd,
    listTotalUsd,
    effectiveDiscountPct: effectiveDiscountPct(netTotalUsd, listTotalUsd),
    flags: [...quoteFlags],
    lines,
  };
}
