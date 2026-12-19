# Spec 001 — Postgres database for audit, rules, and approvals

## 1. Context/problem

Ridgeline processes about 4000 RFQs a week. Draft quotes already exist in `data-pack_platform/draft_quotes.json`. The quote approval service must keep the processing result, the approval decision, the audit trail, and the approval-policy versions after a draft is processed.

Those records need one durable Postgres database. The draft file stays the source of the quotes and is not loaded into Postgres. This feature creates that database and the storage for audit, rules, and approvals. It does not process drafts, route quotes, or expose HTTP/CLI actions.

`specs/constitution.md` is not in the repository yet. This spec follows the constitution principles from the project setup: explicit layers, validation at the boundary, domain errors, tests with the work, no secrets in the repo, spec before code, and small reversible changes.

## 2. User stories

- As a platform operator, I want one Postgres database for this service, so that approvals, audit, and rules survive process restarts.
- As a quote specialist, I want each processed draft to have an approval record with its result and status, so that I can see what is waiting for a person.
- As a regional manager or VP, I want approval-policy versions stored with author and effective time, so that thresholds can change without a code deploy.
- As Ridgeline compliance, I want every system operation and manual action recorded with who, what, when, and status before and after, so that every approval can be reconstructed.
- As a security owner, I want database credentials kept out of the repository, so that secrets are not committed.

## 3. Functional requirements

- RF-1. The system shall provide one Postgres database dedicated to this service.
- RF-2. The database shall store approval records. Each record shall identify the draft (`draft_id`, `rfq_id`), keep the processed result needed for later review, keep routing (required role and routed approver, including backup when used), keep status, and keep who decided and when, once a person acts.
- RF-3. An approval record shall not store a copy of `draft_quotes.json` or of the reporting export. The draft file remains the source of the quote lines.
- RF-4. The database shall store approval-rule versions. Each version shall include the policy values used for routing: specialist discount limit, manager discount limit, net-total limit, extraction-confidence minimum, stock-reading maximum age, and reporting-export maximum age. Each version shall also record the author and `effective_at`.
- RF-5. The first rules version shall be the current Ridgeline policy: 15%, 25%, US$ 25,000, confidence 0.85, stock reading 24 hours, reporting export 36 hours.
- RF-6. A later rule change shall add a new version. Earlier versions shall remain readable.
- RF-7. The database shall store an append-only audit log. Each entry shall record who, what, when, and the status before and after. Errors shall be recordable in the same log.
- RF-8. If an audit entry cannot be written, the related action shall fail.
- RF-9. Database connection secrets shall come from the environment. Secret values shall not be stored in the repository.

## 4. Acceptance criteria

- When the database is created, the system shall contain storage for approvals, rules, and audit.
- When a processed draft result is saved, the system shall keep `draft_id`, `rfq_id`, processed result, routing, and status on the approval record.
- When a person approves or rejects later, the system shall be able to record who decided and when on that approval record.
- When approval data is saved, the system shall not copy `draft_quotes.json` into the database.
- When the database is first ready, the system shall contain rules version 1 with 15%, 25%, US$ 25,000, confidence 0.85, stock age 24 hours, and export age 36 hours.
- When a new rules version is saved, the system shall keep the previous version and record the new author and `effective_at`.
- When an auditable action occurs, the system shall append who, what, when, and status before and after.
- When an audit write fails, the system shall fail the related action.
- When the repository is inspected, the system shall show no database password or other connection secret.

## 5. Out of scope

- Reading or processing `draft_quotes.json`
- Pricing, stock checks, duplicate detection, and routing logic
- HTTP or CLI login, list, approve, reject, or rule-change commands
- Wiring the Node service to Postgres
- Reporting database access and Stock API calls
- Loading drafts, products, customers, contract prices, or approvers into Postgres
- Sending a quote to a customer, writing to SAP, or sending email
- Production deploy, containers, and load balancing

## 6. Open questions

- None remaining for this spec. Local vs hosted Postgres, migration tooling, and table layout belong in the plan, after human review of this spec.
