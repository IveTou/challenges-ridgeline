# Plan 002 — Startup checks, draft pricing, and stock

Reads `specs/002-startup-price-stock/spec.md`. `specs/constitution.md` is still missing; this plan follows the setup constitution: layers `http/cli → service → store`, Zod at the boundary, domain errors, tests with the work, no secrets in the repo.

This feature starts the service, checks resources, reads drafts, applies price and stock, and logs to the terminal and the audit log. It does not route quotes or persist approval records.

Feature 001 is only partly implemented: domain schemas exist, but `pg`, migrations, and `AuditStore` do not. This plan treats a working audit store as a prerequisite.

## 1. Architecture

Layers and files:

- `src/domain/draft.ts` — draft quote types and Zod. No IO.
- `src/domain/reporting.ts` — product, customer, contract price, export metadata types and Zod. No IO.
- `src/domain/stock.ts` — stock reading types and Zod. No IO.
- `src/domain/pricing.ts` — pure price selection, discount, effective discount, and flags. No IO.
- `src/domain/errors.ts` — domain error classes for missing resources, invalid input, and audit failure.
- `src/store/draft-store.ts` — read `draft_quotes.json`.
- `src/store/reporting-store.ts` — read-only CSV/JSON reporting export.
- `src/store/stock-client.ts` — Stock API interface.
- `src/store/http-stock-client.ts` — `GET` with timeout and retries.
- `src/store/audit-store.ts` and `src/store/postgres/` — reuse or finish the 001 audit adapter.
- `src/service/audit-log.ts` — write one structured record to the terminal and `AuditStore`.
- `src/service/startup-check.ts` — health, reporting folder, draft file.
- `src/service/process-drafts.ts` — read drafts, price, stock, flags.
- `src/index.ts` — `npm run dev` boots Express on localhost:3000, runs startup check, then processes drafts if checks pass.
- `.env.example` — add `STOCK_API_BASE_URL`, `REPORTING_DB_PATH`, `DRAFT_QUOTES_PATH`, `PROCESSING_NOW`. No secret values.

Dependency rule: `src/index.ts` → service → store. Domain does no IO. Service never imports Express.

`src/cli.ts` stays unused in this feature. No quote HTTP routes.

## 2. Data model

### DraftQuote

- `draftId`, `rfqId`, `customerId`, `createdAt`, `preparedBy`, `proposedDiscountPct`
- `lines`: `{ line, partNumber, description, quantity, unit, extractionConfidence }[]`

Zod: `draftQuoteSchema`, `draftQuotesFileSchema` for `{ drafts: DraftQuote[] }`.

### Reporting

- Product: `partNumber`, `listPrice`, `status`
- Customer: `customerId`, `region`, `pricingTier`
- ContractPrice: `customerId`, `partNumber`, `contractPrice`, `validFrom`, `validTo`
- ExportMetadata: `exportedAt`

Zod schemas validate each row after CSV parse.

### StockReading

- `partNumber`
- `warehouses`: record of warehouse → quantity
- `asOf`
- `status`: `ok` | `not_found` | `unavailable`

### PricedDraft

Reuse `processedResultSchema` from feature 001 for the computed result:

- line `unitPriceUsd`, `priceSource` (`contract` | `list`), `flags`, `stockStatus`
- quote `netTotalUsd`, `listTotalUsd`, `effectiveDiscountPct`, `flags`

Flags used in this feature: `expired_contract`, `stale_export`, `stale_stock`, `stock_unavailable`, `part_not_found`, `out_of_stock`.

### Audit

Reuse `auditEntrySchema`. Actor is `system`. Terminal output uses the same fields: who, what, when, status before, status after, error.

## 3. Contracts

No new HTTP routes and no quote CLI commands.

Operator contracts:

- Start local Stock API mock: `python data-pack_platform/mock_stock_api.py` with `MOCK_FAILURE_RATE=0` while developing.
- `npm run dev`
  - Input: env `STOCK_API_BASE_URL` (default `http://localhost:8080`), `REPORTING_DB_PATH`, `DRAFT_QUOTES_PATH`, `DATABASE_URL`, optional `PROCESSING_NOW`
  - Startup: `GET /v1/health`, reporting path exists, draft file exists
  - Success: process each draft; print priced and stock-checked results
  - Failure: log error, do not process, process exits non-zero or server stays up without processing — see human decisions
- Stock client:
  - `GET /v1/stock/{part_number}` or batch `GET /v1/stock?part_numbers=`
  - Timeout and retries with backoff; honor `retry_after_seconds` on 503
  - 404 → `not_found`; exhausted retries → `unavailable`
- Reporting store: read-only file access. No writes.

## 4. Decisions and trade-offs

- Read reporting CSVs directly. The data pack allows this, and the spec forbids loading them into Postgres.
- Process on `npm run dev` after a successful startup check, matching the architecture build steps.
- Injectable clock. Default `PROCESSING_NOW` to `2026-10-12T09:30:00-05:00` so sample drafts match the policy date.
- Use current policy ages 24h and 36h in this feature. Loading versioned rules from Postgres waits until 001 `RuleStore` exists, unless that work is finished first.
- Stock batch endpoint when a draft has several parts, max 50.
- Retry policy: 3 attempts, 2s timeout, backoff 200ms then 400ms, or `retry_after_seconds` when the API sends it.
- One audit helper writes terminal JSON and `AuditStore.append`. If append throws, the service raises an audit domain error and stops the action.
- Finish 001 tasks 4, 5, and 9 before 002 audit writes. Without `audit_log`, RF-13 and RF-14 cannot pass.

Trade-off: priced results are logged, not stored as approval rows, because this spec left approval persistence out of scope.

## 5. Test strategy

Use `node:test` via `npm test`.

- Draft, reporting, and stock Zod schemas accept valid fixtures and reject invalid ones.
- Valid contract price is used; missing contract uses list price; expired contract uses list price and flags `expired_contract`.
- `proposedDiscountPct` is applied; effective discount equals `1 - (net / list)`.
- Export older than 36 hours flags `stale_export`.
- Stock 404 flags `part_not_found`; zero quantity in every warehouse flags `out_of_stock`; exhausted retries set `stock_unavailable`.
- Stock `asOf` older than 24 hours flags `stale_stock`.
- Startup check fails when health, reporting path, or draft file is missing; drafts are not read.
- Startup check passes with stubbed healthy resources.
- Audit helper writes the same structured record to a fake terminal and a fake `AuditStore`.
- Fake `AuditStore` failure fails the related action.
- `npm run typecheck` stays green.

Pricing and flag tests use pure domain functions. Startup and process tests stub store interfaces. One optional integration test can call the local mock Stock API.

## Risks

- 001 audit persistence is unfinished; 002 cannot meet audit requirements until that lands.
- The mock Stock API fails about 10% of requests unless `MOCK_FAILURE_RATE=0`.
- Sample export `exported_at` is `2026-10-11T02:00:00-05:00`. At `2026-10-12T09:30:00-05:00` that is 31.5 hours, so the sample export is not stale.
- CSV quoting in `products.csv` descriptions must be parsed correctly.
- If audit logging is required at startup and Postgres is down, the service cannot even record the failure unless terminal logging still happens and the action fails.

## Human decisions

Confirmed:

1. Finish 001 migrate + `AuditStore` before implementing 002.
2. Process drafts automatically on `npm run dev`.
3. If startup checks fail, log, skip processing, and keep the process alive.
4. Hardcode the current policy ages 24h/36h for 002.
5. Read reporting CSVs directly.
