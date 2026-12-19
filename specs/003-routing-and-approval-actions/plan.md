# Plan 003 — Routing, approval queue, and quote actions

Reads `specs/003-routing-and-approval-actions/spec.md`. `specs/constitution.md` is still missing; this plan follows the setup constitution: layers `http/cli → service → store`, Zod at the boundary, domain errors, tests with the work, no secrets in the repo.

This feature finishes processing after price and stock: duplicate detection, routing, backup approvers, and approval persistence. It also adds CLI and HTTP login, list, approve, and reject, with audit on every manual action.

Features 001 and 002 are in place: Postgres stores, startup checks, pricing, stock, and audit logging.

## 1. Architecture

Layers and files:

- `src/domain/approver.ts` — approver types and Zod. No IO.
- `src/domain/duplicate.ts` — same `rfq_id` and same part/quantity lines within 24 hours. No IO.
- `src/domain/routing.ts` — specialist-first routing, discount tiers, flags, backup selection. No IO.
- `src/domain/errors.ts` — add unauthorized, forbidden, and not-found domain errors.
- `src/store/reporting-store.ts` — also read `approvers.csv`. Stay read-only.
- `src/store/approval-store.ts` and Postgres adapter — add `listForApprover()`.
- `src/store/rule-store.ts` — reuse `current()` and `append()`.
- `src/service/process-drafts.ts` — after price and stock, detect duplicates, route, and save approval + audit in one transaction.
- `src/service/auth.ts` — resolve `approver_id` against reporting data.
- `src/service/approval-queue.ts` — list, approve, reject.
- `src/http/` — Express routes and Zod request schemas.
- `src/cli.ts` — CLI commands that call the same services.
- `src/index.ts` — keep startup and processing; mount HTTP routes.
- `outputs/routing_results.json` — written when sample drafts are processed.

Dependency rule: `src/index.ts` and `src/cli.ts` → `src/http` or service → store. Domain does no IO. Service never imports Express.

## 2. Data model

### Approver

- `approverId`, `name`, `role`, `region`
- `backupApproverId`: string | null
- `outOfOfficeFrom`, `outOfOfficeTo`: date | null

Roles in the CSV: `quote_specialist`, `regional_manager`, `sales_operations_director`, `vp_sales`.

### Duplicate check

Input: current draft plus earlier drafts already seen in this run, using `createdAt`.

A later draft is a duplicate when an earlier draft has the same `rfqId`, the same `(partNumber, quantity)` lines, and `createdAt` within 24 hours.

### Routing

Reuse `Approval` from feature 001.

On create:

- `status`: `pending_specialist`
- `requiredRole`: `quote_specialist`
- `routedApproverId`: `preparedBy` if that person is a quote specialist, else backup if out of office
- `backupUsed`: true when the specialist backup is used

After specialist approval, compute the post-specialist tier from current rules:

- effective discount `<= specialistDiscountPct` and net total `< netTotalLimitUsd` → `approved`, no further approver
- effective discount `> managerDiscountPct` → `pending_approver`, `vp_sales`
- else if effective discount `> specialistDiscountPct` or net total `>= netTotalLimitUsd` → `pending_approver`, `regional_manager` for the customer's region

If that manager or VP is out of office on the processing date, route to `backupApproverId` and set `backupUsed`. `requiredRole` stays the original tier even when the backup has another role, such as `U04`.

Specialist-review flags do not skip specialist review. After the specialist approves, those flags are treated as reviewed.

### Routing result file

One object per sample draft, in `draft_quotes.json` order:

- `draft_id`, `status` (`specialist_only` | `approver_required` | `duplicate`)
- `net_total`, `effective_discount_pct`
- `approver_id`: who acts after the specialist, backup already applied; `null` when none
- `specialist_review_flags`: `{ line, reason }[]`
- `duplicate_of`: original `draft_id` or `null`

## 3. Contracts

Identity: login with `approver_id`. Later HTTP calls send `X-Approver-Id`. CLI commands take `--approver <id>`.

### HTTP

- `POST /login` body `{ "approverId": "S01" }` → `{ approverId, name, role, region }`
- `GET /approvals` header `X-Approver-Id` → queue for that person
- `POST /approvals/:draftId/approve` header `X-Approver-Id`
- `POST /approvals/:draftId/reject` header `X-Approver-Id`

Errors: 400 invalid input, 401 unknown or missing approver, 403 wrong person or role, 404 unknown draft.

### CLI

`npm run cli -- <command>`:

- `login <approverId>`
- `list --approver <id>`
- `approve <draftId> --approver <id>`
- `reject <draftId> --approver <id>`

CLI and HTTP call the same services.

### Processing

`npm run dev` still checks resources, then processes drafts. For each non-duplicate it saves the approval and writes `outputs/routing_results.json`.

## 4. Decisions and trade-offs

- Keep specialist review first on every quote, matching the spec, `approval_rules.md`, and the challenge routing output.
- Detect duplicates in the current draft file by `createdAt`, `rfq_id`, and lines. Do not create a second approval row.
- Read `approvers.csv` with the other reporting CSVs. Do not load approvers into Postgres.
- Use current Postgres rules for thresholds, not the 002 hardcoded ages, when routing.
- Store the post-specialist approver on the routing result immediately, even though the approval row stays `pending_specialist` until the specialist acts.
- HTTP identity is `X-Approver-Id`, matching the challenge note that a user id header is enough.
- Approval save and audit stay in `saveWithAudit`. Approve and reject also write audit; if audit fails, the action fails.
- Write `outputs/routing_results.json` because the challenge deliverable requires it.

Trade-off: no password or session store. The header and CLI flag are enough for this challenge and stay easy to replace later.

## 5. Test strategy

Use `node:test` via `npm test`.

- Duplicate: same RFQ and lines within 24 hours; `DQ-24110` is a duplicate of `DQ-24102`.
- Routing tiers: specialist only; manager; VP. At least one test per tier.
- Backup: Central manager `U02` is out on 2026-10-12, so a Central quote that needs a manager routes to `U04`.
- Low confidence, stale stock, stale export, out of stock, not found, expired contract, and unavailable stock appear as specialist-review flags.
- New approvals start `pending_specialist` and persist without a raw draft payload.
- Login accepts `S01` and rejects an unknown id.
- List returns only the logged-in person's queue.
- A non-routed person cannot approve or reject.
- Specialist approve of a low-tier quote becomes `approved`; a high-tier quote becomes `pending_approver`.
- Failed audit rolls back the related approval write.
- HTTP and CLI reject invalid input.
- `npm run typecheck` stays green.

Domain routing and duplicate tests stay pure. Service tests stub stores. HTTP tests call the Express app. One Postgres test covers list and transactional save.

## Risks

- Re-running `npm run dev` can try to insert the same `draft_id` again. Processing should skip drafts that already have an approval row, or upsert only when the row is absent.
- `requiredRole` has no `sales_operations_director`. Backup `U04` must keep the original required role.
- Sample customer `C1008` is West, so `DQ-24102` would route to `U01` after specialist review if the 18% discount stands.
- `DQ-24106` net total is above US$ 25,000, so it needs a manager after specialist review.
- Approval list is not on the store yet.
- If `outputs/` is missing, processing must create it.

## Human decisions

Confirmed:

1. Write `outputs/routing_results.json` during processing.
2. Identify HTTP callers with `X-Approver-Id` after `POST /login`.
3. Pass `--approver <id>` on CLI list, approve, and reject.
4. Keep `requiredRole` as the original tier when a backup such as `U04` is used.
5. Skip drafts that already have an approval row when processing runs again.
