import type { StockReading } from "../domain/stock.js";

export interface StockClient {
  health(): Promise<boolean>;
  getStock(partNumbers: string[]): Promise<StockReading[]>;
}
