# Tasks 003 — Routing, approval queue, and quote actions

Source: `spec.md` and `plan.md` in this folder. Do not implement until `/implement`. Each task is one commit.

- [x] 1. Add approver domain schema and auth errors
  - Create `src/domain/approver.ts`. Add unauthorized, forbidden, and not-found errors in `src/domain/errors.ts`. No IO.
  - Done when schema tests accept a valid approver, reject an unknown role, and `npm run typecheck` passes.
  - Dependencies: none

- [x] 2. Add duplicate detection
  - Create `src/domain/duplicate.ts` for same `rfq_id`, same part/quantity lines, and `createdAt` within 24 hours.
  - Done when tests mark `DQ-24110` as a duplicate of `DQ-24102` and reject a different line set.
  - Dependencies: none

- [x] 3. Add specialist-first routing rules
  - Create `src/domain/routing.ts` for specialist assignment, discount tiers, specialist-review flags, and backup selection. Keep original `requiredRole` when a backup such as `U04` is used.
  - Done when tests cover specialist-only, manager, VP, Central backup `U02` → `U04`, and each specialist-review flag.
  - Dependencies: 1

- [x] 4. Read approvers from reporting data
  - Update `src/store/reporting-store.ts` to load and validate `approvers.csv`. Stay read-only. Require the file in `exists()`.
  - Done when tests read sample-shaped approver rows, reject invalid input, and still confirm reporting access is read-only.
  - Dependencies: 1

- [x] 5. List approvals for the routed person
  - Add `listForApprover()` to `src/store/approval-store.ts` and the Postgres adapter.
  - Done when a Postgres test returns only `pending_specialist` rows for a specialist and only `pending_approver` rows for a manager or VP.
  - Dependencies: none

- [x] 6. Route, persist, and write routing results
  - Update `src/service/process-drafts.ts` to load current rules, skip duplicates, skip drafts that already have an approval row, save new approvals with audit in one transaction, and write `outputs/routing_results.json`.
  - Done when tests skip `DQ-24110` without a second approval row, persist a `pending_specialist` approval, and write one routing result per sample draft.
  - Dependencies: 2, 3, 4, 5

- [x] 7. Add login by approver id
  - Create `src/service/auth.ts` to resolve `approver_id` from reporting data and audit the login.
  - Done when tests accept `S01`, reject an unknown id, and fail the action if audit write fails.
  - Dependencies: 4

- [x] 8. Add list, approve, and reject
  - Create `src/service/approval-queue.ts`. Only the routed person acts. Specialist approve applies the post-specialist tier. Reject sets `rejected`. Save approval and audit together.
  - Done when tests list only that person's queue, refuse a non-routed actor, approve a low-tier quote to `approved`, approve a high-tier quote to `pending_approver`, and reject to `rejected`.
  - Dependencies: 3, 5, 7

- [x] 10. Add HTTP routes
  - Create `src/http/` with Zod bodies and `X-Approver-Id`. Mount `POST /login`, `GET /approvals`, approve, and reject. Map domain errors to 400, 401, 403, and 404.
  - Done when HTTP tests cover login success/failure, list, forbidden approve, and invalid input. Service code does not import Express.
  - Dependencies: 8

- [x] 11. Add the CLI
  - Create `src/cli.ts` for `login`, `list`, `approve`, and `reject`. Keep `npm run cli` pointing at `src/cli.ts`.
  - Done when CLI tests cover login, list, and invalid input, and the commands call the same services as HTTP.
  - Dependencies: 8

- [x] 12. Mount HTTP and keep processing on `npm run dev`
  - Update `src/index.ts` to mount the HTTP app after startup and processing. Keep the process alive if startup checks fail.
  - Done when a successful start still processes drafts and `POST /login` works on localhost:3000.
  - Dependencies: 6, 10

- [x] 13. Confirm the feature gates
  - Run `npm test` and `npm run typecheck` with local Postgres up and `DATABASE_URL` set.
  - Done when both commands pass.
  - Dependencies: 11, 12
