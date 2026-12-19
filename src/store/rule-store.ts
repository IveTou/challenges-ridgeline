import type { RuleVersion } from "../domain/rule.js";

export interface RuleStore {
  current(): Promise<RuleVersion>;
  append(version: RuleVersion): Promise<void>;
  getByVersion(version: number): Promise<RuleVersion | null>;
}
