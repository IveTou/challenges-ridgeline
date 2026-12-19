import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type pg from "pg";
import { createPool } from "./pool.js";
import { migrate } from "./migrate.js";
import { PostgresRuleStore } from "./rule-store.js";

const databaseUrl =
  process.env.DATABASE_URL ??
  "postgres://ridgeline:change-me@localhost:5433/ridgeline";

describe("Postgres RuleStore", () => {
  let pool: pg.Pool;
  let store: PostgresRuleStore;

  before(async () => {
    pool = createPool(databaseUrl);
    await migrate(pool);
    await pool.query("DELETE FROM rule_versions WHERE version > 1");
    store = new PostgresRuleStore(pool);
  });

  after(async () => {
    await pool.end();
  });

  it("returns seeded version 1 as current after migrate", async () => {
    const version1 = await store.getByVersion(1);
    assert.ok(version1);
    assert.equal(version1.specialistDiscountPct, 15);
    assert.equal(version1.managerDiscountPct, 25);
    assert.equal(version1.netTotalLimitUsd, 25000);
    assert.equal(version1.confidenceMin, 0.85);
    assert.equal(version1.stockMaxAgeHours, 24);
    assert.equal(version1.exportMaxAgeHours, 36);
    assert.equal(version1.author, "system");
    assert.equal((await store.current()).version, 1);
  });

  it("appends a later version and keeps version 1 readable", async () => {
    const current = await store.current();
    const nextVersion = current.version + 1;
    await store.append({
      id: randomUUID(),
      version: nextVersion,
      specialistDiscountPct: 16,
      managerDiscountPct: 26,
      netTotalLimitUsd: 26000,
      confidenceMin: 0.85,
      stockMaxAgeHours: 24,
      exportMaxAgeHours: 36,
      author: "M01",
      effectiveAt: "2026-10-13T09:30:00-05:00",
      createdAt: "2026-10-13T09:30:00-05:00",
    });

    const version1 = await store.getByVersion(1);
    const latest = await store.current();
    assert.equal(version1?.version, 1);
    assert.equal(version1?.specialistDiscountPct, 15);
    assert.equal(latest.version, nextVersion);
    assert.equal(latest.author, "M01");
  });
});
