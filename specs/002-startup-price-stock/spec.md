# Spec 002 — Startup checks, draft pricing, and stock

## 1. Context/problem

Ridgeline already has draft quotes in `data-pack_platform/draft_quotes.json`. Before the service processes them, it must confirm that the Stock API, the reporting data, and the draft file are available. If any of those checks fails, processing must not start.

After a successful check, the service reads each draft, applies contract or list price from the reporting data, and checks stock. Every system operation and every error must appear on the terminal and in the audit log.

This feature does not route quotes, detect duplicates, or persist approval records. Feature 001 defined Postgres storage; this spec uses the audit log for operations and errors.

`specs/constitution.md` is not in the repository yet. This spec follows the constitution principles from the project setup: explicit layers, validation at the boundary, domain errors, tests with the work, no secrets in the repo, spec before code, and small reversible changes.

Assume the current time is Monday, October 12, 2026, 09:30 Central when the sample drafts are processed.

## 2. User stories

- As a platform operator, I want the service to check the Stock API, reporting data, and draft file at startup, so that processing does not run on missing resources.
- As a quote specialist, I want each draft priced from the reporting data, so that contract and list prices are applied before a person reviews the quote.
- As a quote specialist, I want each line checked against stock, so that missing, unavailable, or stale stock is visible and not invented.
- As Ridgeline compliance, I want every startup check, draft read, price, stock check, and error written to the terminal and the audit log, so that the run can be reconstructed.
- As a security owner, I want reporting access to stay read-only, so that the service cannot change SAP export data.

## 3. Functional requirements

- RF-1. On start, the system shall call Stock API `GET /v1/health` and confirm that the reporting data and `data-pack_platform/draft_quotes.json` exist.
- RF-2. If any startup check fails, the system shall write the error to the terminal and the audit log, and shall not read or process drafts.
- RF-3. If every startup check passes, the system shall read the drafts from `draft_quotes.json`. The file remains the source of the drafts and is not copied into Postgres.
- RF-4. For each draft line, the system shall use the customer's contract price when one exists and is valid on the processing date. Otherwise it shall use the list price.
- RF-5. If a contract price exists but has expired, the system shall use the list price and flag the line for the specialist.
- RF-6. The system shall apply the draft `proposed_discount_pct` on top of the line price.
- RF-7. The system shall compute effective discount as `1 - (quote net total / quote total at list price)`.
- RF-8. If the reporting export is older than 36 hours, the system shall flag the quote for the specialist.
- RF-9. The system shall read stock with timeout and retries. When retries are exhausted, it shall mark stock unavailable. It shall not invent stock and shall not block the rest of the run.
- RF-10. If a part is out of stock in all warehouses, or is not found, the system shall flag the line for the specialist.
- RF-11. If a stock reading is older than 24 hours, the system shall flag the quote for the specialist.
- RF-12. Reporting data shall be read-only. The system shall not write to SAP or to the reporting export.
- RF-13. Every system operation in this feature, including startup checks, draft reads, pricing, stock checks, and errors, shall be written to the terminal and to the audit log in a structured, simple form, with who, what, when, and status before and after.
- RF-14. If an audit write fails, the related action shall fail.
- RF-15. External input from the draft file, reporting data, and Stock API shall be validated before it becomes domain data.

## 4. Acceptance criteria

- When the service starts and Stock API health, reporting data, and `draft_quotes.json` are available, the system shall continue to reading drafts.
- When any startup check fails, the system shall log the error on the terminal and in the audit log, and shall not process drafts.
- When a valid contract price exists for the customer and part, the system shall use that contract price on the line.
- When no valid contract price exists, the system shall use the list price.
- When a contract price exists but is expired, the system shall use the list price and flag the line.
- When a draft is priced, the system shall apply `proposed_discount_pct` and compute the effective discount from net total and list total.
- When the reporting export is older than 36 hours, the system shall flag the quote for the specialist.
- When stock retries are exhausted, the system shall mark stock unavailable and continue.
- When a part is missing or out of stock in every warehouse, the system shall flag the line for the specialist.
- When a stock reading is older than 24 hours, the system shall flag the quote for the specialist.
- When a startup check, draft read, price, stock check, or error occurs, the system shall write a structured record to the terminal and the audit log.
- When an audit write fails, the system shall fail the related action.

## 5. Out of scope

- Approval routing to specialist, regional manager, VP, or backup
- Duplicate detection
- Persisting approval records or processed quote results in Postgres
- HTTP or CLI login, list, approve, reject, or rule-change commands
- Loading drafts, products, customers, contract prices, or approvers into Postgres
- Changing a price without a person
- Sending a quote to a customer, writing to SAP, or sending email
- Production deploy, containers, and load balancing

## 6. Open questions

- None remaining for this spec. How reporting CSVs are read, Stock API retry timings, and log field names belong in the plan, after human review of this spec.
