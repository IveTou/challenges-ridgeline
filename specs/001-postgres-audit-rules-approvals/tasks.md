# Tasks 001 — Postgres database for audit, rules, and approvals

Source: `spec.md` and `plan.md` in this folder. Do not implement until `/implement`. Each task is one commit.

- [x] 1. Record Postgres as the store in project instructions
  - Update `.cursor/rules/instructions.mdc` so `src/store` is Postgres persistence behind an interface.
  - Done when the instructions no longer say in-memory store.
  - Dependencies: none

- [x] 2. Add local Postgres and env names
  - Add `docker-compose.yml` for one local Postgres database.
  - Add `.env.example` with `DATABASE_URL` and local Postgres names, no secret values.
  - Done when Compose starts Postgres and `.env.example` contains no password value from a real `.env`.
  - Dependencies: none

- [x] 3. Add domain types and Zod schemas
  - Create `src/domain/rule.ts`, `src/domain/approval.ts`, and `src/domain/audit.ts` with the plan data model. No IO.
  - Done when `src/domain/*.test.ts` accepts valid rule, approval, and audit objects and rejects invalid ones, and `npm run typecheck` passes.
  - Dependencies: none

- [ ] 4. Add Postgres driver and migrate script shell
  - Add `pg` and `@types/pg`. Add `npm run db:migrate` that reads `DATABASE_URL` from the environment.
  - Done when migrate without `DATABASE_URL` exits non-zero and does not print a connection secret, and `npm run typecheck` passes.
  - Dependencies: 2

- [ ] 5. Create approvals, rule_versions, and audit_log
  - Add `db/migrations/001_init.sql` for the three tables. Apply it from `db:migrate`.
  - Done when migrate on an empty database creates `approvals`, `rule_versions`, and `audit_log`.
  - Dependencies: 4

- [ ] 6. Seed current policy as rules version 1
  - Add `db/seed_rules_v1.sql` with 15%, 25%, US$ 25,000, confidence 0.85, stock 24h, export 36h, author `system`.
  - Done when after migrate, version 1 exists with those values.
  - Dependencies: 5

- [ ] 7. Implement RuleStore
  - Add `src/store/rule-store.ts` and `src/store/postgres/` adapter for `current()` and `append()`.
  - Done when tests show `current()` returns version 1 after seed, append of version 2 leaves version 1 readable, and `current()` returns version 2.
  - Dependencies: 3, 6

- [ ] 8. Implement ApprovalStore
  - Add `src/store/approval-store.ts` and Postgres adapter for `save()` and `getByDraftId()`.
  - Done when tests save and reload `draftId`, `rfqId`, routing, status, and `processedResult`; the row has no raw draft payload; `decidedBy` / `decidedAt` can be written later.
  - Dependencies: 3, 5

- [ ] 9. Implement append-only AuditStore
  - Add `src/store/audit-store.ts` and Postgres adapter for `append()`. No update or delete.
  - Done when tests append who, what, when, status before and after, including an error entry.
  - Dependencies: 3, 5

- [ ] 10. Fail the approval write when audit insert fails
  - Save approval and audit in one transaction in the Postgres adapter.
  - Done when a forced audit failure rolls back the related approval write.
  - Dependencies: 8, 9

- [ ] 11. Confirm the feature gates
  - Run `npm test` and `npm run typecheck`.
  - Done when both commands pass with local Postgres up and `DATABASE_URL` set.
  - Dependencies: 7, 10
