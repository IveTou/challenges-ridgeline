import { z } from "zod";
import {
  stockHealthSchema,
  stockReadingSchema,
  type StockReading,
} from "../domain/stock.js";
import type { StockClient } from "./stock-client.js";

const stockItemSchema = z.object({
  part_number: z.string(),
  warehouses: z.record(z.string(), z.number().nonnegative()),
  as_of: z.string(),
});

const stockBatchSchema = z.object({
  items: z.array(stockItemSchema),
  not_found: z.array(z.string()),
});

const retryBodySchema = z.object({
  retry_after_seconds: z.number().optional(),
});

export type HttpStockClientOptions = {
  baseUrl: string;
  timeoutMs?: number;
  attempts?: number;
  sleep?: (ms: number) => Promise<void>;
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class HttpStockClient implements StockClient {
  private readonly timeoutMs: number;
  private readonly attempts: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: HttpStockClientOptions) {
    this.timeoutMs = options.timeoutMs ?? 2000;
    this.attempts = options.attempts ?? 3;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async health(): Promise<boolean> {
    try {
      const response = await this.request("/v1/health");
      if (!response.ok) {
        return false;
      }
      return stockHealthSchema.safeParse(await response.json()).success;
    } catch {
      return false;
    }
  }

  async getStock(partNumbers: string[]): Promise<StockReading[]> {
    if (partNumbers.length === 0) {
      return [];
    }

    const readings: StockReading[] = [];
    for (let index = 0; index < partNumbers.length; index += 50) {
      readings.push(...(await this.getStockBatch(partNumbers.slice(index, index + 50))));
    }
    return readings;
  }

  private async getStockBatch(partNumbers: string[]): Promise<StockReading[]> {
    const query = encodeURIComponent(partNumbers.join(","));
    try {
      const response = await this.request(`/v1/stock?part_numbers=${query}`);
      if (response.status === 404) {
        return partNumbers.map((partNumber) =>
          unavailableOrMissing(partNumber, "not_found"),
        );
      }
      if (!response.ok) {
        return partNumbers.map((partNumber) =>
          unavailableOrMissing(partNumber, "unavailable"),
        );
      }

      const parsed = stockBatchSchema.parse(await response.json());
      const found = new Map(
        parsed.items.map((item) => {
          const reading = stockReadingSchema.parse({
            partNumber: item.part_number,
            warehouses: item.warehouses,
            asOf: item.as_of,
            status: "ok",
          });
          return [item.part_number, reading] as const;
        }),
      );

      return partNumbers.map((partNumber) => {
        const reading = found.get(partNumber);
        if (reading) {
          return reading;
        }
        if (parsed.not_found.includes(partNumber)) {
          return unavailableOrMissing(partNumber, "not_found");
        }
        return unavailableOrMissing(partNumber, "unavailable");
      });
    } catch {
      return partNumbers.map((partNumber) =>
        unavailableOrMissing(partNumber, "unavailable"),
      );
    }
  }

  private async request(pathname: string): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= this.attempts; attempt += 1) {
      try {
        const response = await fetch(`${this.options.baseUrl}${pathname}`, {
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (response.status !== 503) {
          return response;
        }
        lastError = new Error("service_unavailable");
        if (attempt < this.attempts) {
          await this.sleep(await retryDelayMs(response, attempt));
        }
      } catch (error) {
        lastError = error;
        if (attempt < this.attempts) {
          await this.sleep(attempt === 1 ? 200 : 400);
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("stock request failed");
  }
}

async function retryDelayMs(response: Response, attempt: number): Promise<number> {
  try {
    const body = retryBodySchema.parse(await response.clone().json());
    if (body.retry_after_seconds) {
      return body.retry_after_seconds * 1000;
    }
  } catch {
    // use default backoff
  }
  return attempt === 1 ? 200 : 400;
}

function unavailableOrMissing(
  partNumber: string,
  status: "not_found" | "unavailable",
): StockReading {
  return {
    partNumber,
    warehouses: {},
    asOf: null,
    status,
  };
}
