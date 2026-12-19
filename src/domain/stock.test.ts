import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stockHealthSchema, stockReadingSchema } from "./stock.js";

describe("stock schemas", () => {
  it("accepts a successful stock reading", () => {
    const parsed = stockReadingSchema.parse({
      partNumber: "RL104165",
      warehouses: { DAL: 25, PHX: 28, ATL: 0 },
      asOf: "2026-10-12T08:00:00-05:00",
      status: "ok",
    });
    assert.equal(parsed.status, "ok");
    assert.equal(parsed.warehouses.DAL, 25);
  });

  it("accepts health ok", () => {
    assert.equal(stockHealthSchema.parse({ status: "ok" }).status, "ok");
  });

  it("rejects an unknown stock status", () => {
    const result = stockReadingSchema.safeParse({
      partNumber: "RL104165",
      warehouses: {},
      asOf: null,
      status: "guessed",
    });
    assert.equal(result.success, false);
  });
});
