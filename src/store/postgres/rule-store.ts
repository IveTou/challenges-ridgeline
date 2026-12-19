import type pg from "pg";
import { ResourceMissingError } from "../../domain/errors.js";
import { ruleVersionSchema, type RuleVersion } from "../../domain/rule.js";
import type { RuleStore } from "../rule-store.js";

type RuleRow = {
  id: string;
  version: number;
  specialist_discount_pct: string | number;
  manager_discount_pct: string | number;
  net_total_limit_usd: string | number;
  confidence_min: string | number;
  stock_max_age_hours: string | number;
  export_max_age_hours: string | number;
  author: string;
  effective_at: Date | string;
  created_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapRule(row: RuleRow): RuleVersion {
  return ruleVersionSchema.parse({
    id: row.id,
    version: Number(row.version),
    specialistDiscountPct: Number(row.specialist_discount_pct),
    managerDiscountPct: Number(row.manager_discount_pct),
    netTotalLimitUsd: Number(row.net_total_limit_usd),
    confidenceMin: Number(row.confidence_min),
    stockMaxAgeHours: Number(row.stock_max_age_hours),
    exportMaxAgeHours: Number(row.export_max_age_hours),
    author: row.author,
    effectiveAt: toIso(row.effective_at),
    createdAt: toIso(row.created_at),
  });
}

export class PostgresRuleStore implements RuleStore {
  constructor(private readonly pool: pg.Pool) {}

  async current(): Promise<RuleVersion> {
    const result = await this.pool.query<RuleRow>(
      `SELECT *
       FROM rule_versions
       ORDER BY effective_at DESC, version DESC
       LIMIT 1`,
    );
    const row = result.rows[0];
    if (!row) {
      throw new ResourceMissingError("no rule version found");
    }
    return mapRule(row);
  }

  async getByVersion(version: number): Promise<RuleVersion | null> {
    const result = await this.pool.query<RuleRow>(
      `SELECT * FROM rule_versions WHERE version = $1`,
      [version],
    );
    const row = result.rows[0];
    return row ? mapRule(row) : null;
  }

  async append(version: RuleVersion): Promise<void> {
    const parsed = ruleVersionSchema.parse(version);
    await this.pool.query(
      `INSERT INTO rule_versions (
        id, version, specialist_discount_pct, manager_discount_pct,
        net_total_limit_usd, confidence_min, stock_max_age_hours,
        export_max_age_hours, author, effective_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        parsed.id,
        parsed.version,
        parsed.specialistDiscountPct,
        parsed.managerDiscountPct,
        parsed.netTotalLimitUsd,
        parsed.confidenceMin,
        parsed.stockMaxAgeHours,
        parsed.exportMaxAgeHours,
        parsed.author,
        parsed.effectiveAt,
        parsed.createdAt,
      ],
    );
  }
}
