# Spec 003 — Routing, approval queue, and quote actions

## 1. Context/problem

Feature 002 prices each draft and checks stock, then logs the result. The processed quote is not stored, not checked for duplicates, and not routed to a person. Feature 001 already stores rule versions, approval rows, and an append-only audit log.

After price and stock, the service must detect duplicate drafts, apply the current approval policy, choose a backup when the owner is out, and save an approval record. A quote specialist reviews every quote first. If a regional manager or VP is also required, the quote then waits for that routed approver. People log in, list the queue, approve, and reject through CLI and HTTP. Every manual action is audited.

`specs/constitution.md` is not in the repository yet. This spec follows the constitution principles from the project setup: explicit layers, validation at the boundary, domain errors, tests with the work, no secrets in the repo, spec before code, and small reversible changes.

Assume the current time is Monday, October 12, 2026, 09:30 Central when the sample drafts are processed.

## 2. User stories

- As a quote specialist, I want every priced quote saved and placed in my review queue, so that I can sign off before anyone else acts.
- As a regional manager or VP, I want quotes that exceed my threshold to reach me after specialist review, so that high discount or high value quotes get the required approval.
- As a regional manager, I want a backup to receive my queue when I am out of office, so that quotes are not stuck.
- As a quote specialist, I want a resubmitted draft with the same RFQ and the same lines within 24 hours treated as a duplicate, so that a second approval request is not opened.
- As a platform operator, I want login, list, approve, and reject on both CLI and HTTP, so that people can use either entry.
- As Ridgeline compliance, I want every login, list, approve, reject, duplicate, routing decision, and error written to the terminal and the audit log, so that the run can be reconstructed.
- As a security owner, I want only the routed person to approve or reject, so that the wrong role cannot act.

## 3. Functional requirements

- RF-1. After a draft is priced and stock-checked, the system shall load the current rule version from Postgres and use those policy values for routing.
- RF-2. The system shall treat a draft as a duplicate when another draft with the same `rfq_id` and the same lines was received in the previous 24 hours. Lines are the same when part numbers and quantities match.
- RF-3. When a draft is a duplicate, the system shall not create a second approval record. It shall log the duplicate on the terminal and in the audit log.
- RF-4. When a draft is not a duplicate, the system shall save an approval record with `draftId`, `rfqId`, processed result, routing, and status. The record shall not store a copy of `draft_quotes.json`.
- RF-5. Every new approval shall start in `pending_specialist`. A quote specialist shall review every quote before any manager or VP acts.
- RF-6. After specialist approval, if effective discount is 15% or less and net total is under US$ 25,000, and no specialist-review flag remains, the system shall mark the quote `approved`.
- RF-7. After specialist approval, if effective discount is over 15% up to 25%, or net total is US$ 25,000 or more, the system shall set status `pending_approver` and route to the regional manager for the customer's region.
- RF-8. After specialist approval, if effective discount is over 25%, the system shall set status `pending_approver` and route to the VP of Sales.
- RF-9. A line with extraction confidence below 0.85, a part that is out of stock or not found, a stock reading older than 24 hours, a reporting export older than 36 hours, an expired contract, or unavailable stock shall keep the quote with the specialist until the specialist acts. Those flags do not skip specialist review.
- RF-10. The system shall read `approvers.csv` as read-only reporting data. If the required approver is out of office on the processing date, the system shall route to that person's `backup_approver_id` and record that a backup was used.
- RF-11. For the specialist stage, the system shall route to the draft `prepared_by` specialist when that person is a quote specialist. If that specialist is out of office, the system shall use the backup.
- RF-12. A person shall log in on CLI and HTTP with an `approver_id` from `approvers.csv`. An unknown id shall be rejected.
- RF-13. After login, a person shall list the quotes waiting for them: a quote specialist sees `pending_specialist` quotes routed to them; a regional manager or VP sees `pending_approver` quotes routed to them.
- RF-14. Only the routed approver for the current status shall approve or reject that quote. Any other person shall be refused.
- RF-15. When the routed specialist approves, the system shall apply RF-6, RF-7, or RF-8. When the routed manager or VP approves, the system shall mark the quote `approved`. When the routed person rejects, the system shall mark the quote `rejected`.
- RF-16. Login, list, approve, reject, duplicate detection, routing, approval persistence, and errors shall be written to the terminal and the audit log with who, what, when, and status before and after.
- RF-17. If an audit write fails, the related action shall fail. Approval persistence and the matching audit entry shall succeed or fail together.
- RF-18. CLI and HTTP shall enforce the same login, list, approve, and reject rules. `src/cli.ts` and `src/http` shall exist, and `npm run cli` shall run the CLI.
- RF-19. External input from `approvers.csv`, CLI, and HTTP shall be validated before it becomes domain data.
- RF-20. The system shall not send a quote to a customer, write to SAP, or change a price without a person.

## 4. Acceptance criteria

- When a priced draft is not a duplicate, the system shall save one approval row in `pending_specialist` with the processed result and routing.
- When a draft has the same `rfq_id` and the same lines as a draft received in the last 24 hours, the system shall not create a second approval record and shall log the duplicate.
- When the sample drafts are processed, the system shall treat `DQ-24110` as a duplicate of `DQ-24102`.
- When a new approval is saved, the system shall route it to the preparing specialist, or to that specialist's backup if the specialist is out of office.
- When the required manager or VP is out of office on the processing date, the system shall route to the backup and record that a backup was used.
- When a specialist approves a quote at or under 15% effective discount and under US$ 25,000 net total, the system shall mark it `approved`.
- When a specialist approves a quote over 15% and up to 25% effective discount, or with net total of US$ 25,000 or more, the system shall set `pending_approver` for the regional manager or backup.
- When a specialist approves a quote over 25% effective discount, the system shall set `pending_approver` for the VP or backup.
- When a person logs in with a known `approver_id`, the system shall accept the login. When the id is unknown, the system shall reject it.
- When a logged-in person lists the queue, the system shall return only the quotes waiting for that person.
- When a person who is not the routed approver tries to approve or reject, the system shall refuse the action.
- When the routed approver rejects a quote, the system shall mark it `rejected`.
- When a login, list, approve, reject, duplicate, routing, persistence, or error occurs, the system shall write a structured record to the terminal and the audit log.
- When an audit write fails, the system shall fail the related action and shall not leave a partial approval write.
- When CLI or HTTP receives invalid input, the system shall reject it before domain processing.

## 5. Out of scope

- Changing a price, substituting a part, or editing draft lines
- Sending a quote to a customer, writing to SAP, or sending email
- Loading drafts, products, customers, contract prices, or approvers into Postgres
- Password, SSO, or session stores beyond login with `approver_id`
- Changing approval rule versions through CLI or HTTP
- Production deploy, containers, and load balancing
- Reprocessing already saved approvals when a rule version changes

## 6. Open questions

- None remaining for this spec. HTTP paths, CLI command names, and session handling belong in the plan, after human review of this spec.
