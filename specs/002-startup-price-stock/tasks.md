# Tasks 002 — Startup checks, draft pricing, and stock

Source: `spec.md` and `plan.md` in this folder. Do not implement until `/implement`. Each task is one commit.

- [x] 1. Finish the 001 audit prerequisite
  - Complete 001 tasks 4, 5, and 9: `pg`, `db:migrate`, `audit_log` table, and append-only `AuditStore`.
  - Done when migrate creates `audit_log` and AuditStore tests append who, what, when, status before and after, including an error entry.
  - Dependencies: none

- [x] 2. Add env names for stock, reporting, drafts, and processing time
  - Update `.env.example` with `STOCK_API_BASE_URL`, `REPORTING_DB_PATH`, `DRAFT_QUOTES_PATH`, and `PROCESSING_NOW`. No secret values.
  - Done when `.env.example` lists those names and still contains no real `.env` secrets.
  - Dependencies: none

- [x] 3. Add draft, reporting, and stock domain schemas
  - Create `src/domain/draft.ts`, `src/domain/reporting.ts`, `src/domain/stock.ts`, and `src/domain/errors.ts`. No IO.
  - Done when schema tests accept valid fixtures and reject invalid ones, and `npm run typecheck` passes.
  - Dependencies: none

- [x] 4. Add pure pricing and flag rules
  - Create `src/domain/pricing.ts` for contract/list price, expired contract, discount, effective discount, stale export (36h), stale stock (24h), not found, out of stock, and unavailable stock.
  - Done when pricing tests cover valid contract, list fallback, expired contract, discount math, and each flag.
  - Dependencies: 3

- [x] 5. Add the terminal and audit log helper
  - Create `src/service/audit-log.ts` to write one structured record to the terminal and `AuditStore`.
  - Done when tests show the same record on a fake terminal and fake store, and a fake store failure fails the action.
  - Dependencies: 1

- [x] 6. Add read-only draft and reporting stores
  - Create `src/store/draft-store.ts` and `src/store/reporting-store.ts`. Validate with Zod. Do not write files.
  - Done when tests read sample-shaped fixtures, reject invalid input, and confirm reporting access is read-only.
  - Dependencies: 3

- [x] 7. Add the Stock API client
  - Create `src/store/stock-client.ts` and `src/store/http-stock-client.ts` with timeout, retries, backoff, 404 → `not_found`, and exhausted retries → `unavailable`.
  - Done when tests cover health success/failure, a successful reading, 404, and exhausted retries.
  - Dependencies: 3

- [x] 8. Add the startup check service
  - Create `src/service/startup-check.ts` for Stock API health, reporting path, and draft file. On failure, log and do not read drafts.
  - Done when tests fail each missing resource without reading drafts, and pass when all three stubs are healthy.
  - Dependencies: 5, 6, 7

- [x] 9. Add draft processing
  - Create `src/service/process-drafts.ts` to read drafts, price each line, check stock, and log each operation.
  - Done when tests process a stubbed draft to a priced result with stock flags, and continue after `stock_unavailable`.
  - Dependencies: 4, 8

- [x] 10. Run startup and processing from `npm run dev`
  - Update `src/index.ts` to listen on localhost:3000, run the startup check, process drafts only when checks pass, and keep the process alive if checks fail.
  - Done when a failed check logs and skips processing, and a successful check processes drafts. `src/service` does not import Express.
  - Dependencies: 2, 9

- [x] 11. Confirm the feature gates
  - Run `npm test` and `npm run typecheck` with local Postgres up and `DATABASE_URL` set.
  - Done when both commands pass.
  - Dependencies: 10
