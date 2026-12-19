# Plan 001 — Postgres database for audit, rules, and approvals

Reads `specs/001-postgres-audit-rules-approvals/spec.md`. `specs/constitution.md` is still missing; this plan follows the setup constitution: layers `http/cli → service → store`, Zod at the boundary, domain errors, tests with the work, no secrets in the repo.

This feature creates the database, schema, seed, and the store contracts those tables need. It does not process drafts or add approve/reject HTTP/CLI commands.

## 1. Architecture

Layers and files:

- `src/domain/approval.ts`, `src/domain/rule.ts`, `src/domain/audit.ts` — types and Zod schemas. No IO.
- `src/store/approval-store.ts`, `src/store/rule-store.ts`, `src/store/audit-store.ts` — persistence interfaces.
- `src/store/postgres/` — Postgres adapters behind those interfaces. Domain does not import this.
- `src/service/` — not used in this feature. Later features call store through service.
- `src/http/`, `src/cli.ts` — unchanged. No new routes or quote commands.
- `db/migrations/001_init.sql` — create `approvals`, `rule_versions`, and `audit_log`.
- `db/seed_rules_v1.sql` — insert current policy as version 1.
- `scripts/db-migrate.ts` — apply migrations and seed using `DATABASE_URL` from the environment.
- `docker-compose.yml` — local Postgres only, for development. Not the production two-container deploy.
- `.env.example` — `DATABASE_URL` and local Postgres names, no secret values.
- `package.json` — add `pg` and `@types/pg`; add `db:migrate` script.

Dependency rule for this slice: migrate script and tests → store → Postgres. No HTTP/CLI quote flow yet.

`instructions.mdc` still says in-memory store. This feature uses Postgres, matching the approved spec and `docs/production-architecture.md`. The in-memory line should be updated after this plan is accepted.

## 2. Data model

### RuleVersion

- `id`: uuid
- `version`: positive integer, unique
- `specialistDiscountPct`: 15 on version 1
- `managerDiscountPct`: 25 on version 1
- `netTotalLimitUsd`: 25000 on version 1
- `confidenceMin`: 0.85 on version 1
- `stockMaxAgeHours`: 24 on version 1
- `exportMaxAgeHours`: 36 on version 1
- `author`: string
- `effectiveAt`: ISO datetime
- `createdAt`: ISO datetime

Zod: `ruleVersionSchema`. Inserts of a new version are validated before write. Version 1 seed uses author `system`.

### Approval

- `id`: uuid
- `draftId`: string
- `rfqId`: string
- `status`: `pending_specialist` | `pending_approver` | `approved` | `rejected`
- `requiredRole`: `quote_specialist` | `regional_manager` | `vp_sales`
- `routedApproverId`: string
- `backupUsed`: boolean
- `processedResult`: computed review data only
  - `netTotalUsd`, `listTotalUsd`, `effectiveDiscountPct`
  - `flags`: string[]
  - `lines`: `{ line, partNumber, unitPriceUsd, priceSource, flags, stockStatus }[]`
- `decidedBy`: string | null
- `decidedAt`: ISO datetime | null
- `createdAt`, `updatedAt`

Zod: `approvalSchema`, `processedResultSchema`.

`processedResult` stores computed outcomes needed for later review. It does not store the raw draft document, customer master data, or the reporting export.

### AuditEntry

- `id`: uuid
- `actor`: string (`system` or user id)
- `action`: string
- `entityType`: string
- `entityId`: string | null
- `occurredAt`: ISO datetime
- `statusBefore`: string | null
- `statusAfter`: string | null
- `error`: string | null
- `details`: simple structured object, no secrets

Zod: `auditEntrySchema`. The log is append-only: inserts only.

## 3. Contracts

No HTTP routes and no quote CLI commands in this feature.

Operator contracts:

- Start local Postgres with Compose. Connection comes from `DATABASE_URL`.
- `npm run db:migrate`
  - Input: `DATABASE_URL` in the environment
  - Output: tables `approvals`, `rule_versions`, `audit_log`; rules version 1 present
  - Failure: missing `DATABASE_URL` or migration error exits non-zero; the URL value is not printed
- Store contracts used by later features:
  - `RuleStore.current()` → latest effective `RuleVersion`
  - `RuleStore.append(version)` → new version; previous versions remain
  - `ApprovalStore.save(approval)` / `ApprovalStore.getByDraftId(draftId)`
  - `AuditStore.append(entry)` — if this throws, the caller fails the action

## 4. Decisions and trade-offs

- One database, three tables. Matches the spec and keeps drafts in JSON.
- Version rows instead of updating one rules document. History stays readable; current policy is the latest `effective_at`.
- `processedResult` as JSONB on `approvals`. Avoids copying `draft_quotes.json` while keeping review data with the approval.
- Append-only `audit_log` with no update/delete grants for the app user. Supports RF-7.
- Approval write and audit write share one transaction in the store adapter. If audit insert fails, the approval write rolls back (RF-8).
- Local Docker Postgres for development. Production hosting stays out of this feature.
- SQL migrations plus a small Node migrate script. Avoids a heavy migration framework for three tables.
- `pg` is a new runtime dependency. The current `package.json` does not include it.

Trade-off: the spec listed “wiring the Node service to Postgres” as out of scope. This plan adds domain types, store interfaces, and a migrate script so the schema can be tested. It still does not connect `dev`/`cli` quote flows.

## 5. Test strategy

Use `node:test` via `npm test`. Tests need a running local Postgres and `DATABASE_URL`.

- Migrate on an empty database creates the three tables.
- After migrate, `rule_versions` contains version 1 with 15, 25, 25000, 0.85, 24, 36.
- Inserting version 2 leaves version 1 readable; `current()` returns version 2.
- Saving an approval keeps `draftId`, `rfqId`, routing, status, and `processedResult`.
- Saved approval rows have no raw draft payload.
- `decidedBy` / `decidedAt` can be written later on the same approval.
- Audit append stores who, what, when, status before and after, including an error entry.
- A forced audit failure rolls back the related approval write.
- Missing `DATABASE_URL` fails migrate without printing a secret.
- `npm run typecheck` stays green.

## Risks

- Docker or local Postgres may be unavailable on the machine used for the recording.
- Tests that need Postgres will fail if Compose is not up.
- `processedResult` line fields may need a later spec change once pricing/stock processing exists.
- RF-8 is only fully proven when a later feature performs a real business action; this feature can prove it at the store transaction boundary.

## Human decisions

1. Use Docker Compose for local Postgres? Recommended: yes.
2. Add `pg` and a migrate script in this feature? Recommended: yes, otherwise the schema cannot be applied or tested from the repo.
3. Keep HTTP/CLI quote commands out of this feature? Recommended: yes, per the spec.
4. Update `instructions.mdc` from in-memory store to Postgres store? Recommended: yes, after this plan is accepted.
5. Seed version 1 author as `system`? Recommended: yes.
