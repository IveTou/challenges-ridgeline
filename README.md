# Ridgeline Quote Approvals

## Repository

https://github.com/IveTou/challenges-ridgeline

## How to Run

Need Node 22, Docker, and Python 3.9+.

```bash
cp .env.example .env
docker compose up -d
npm install
npm run db:migrate
```

In a second terminal, start the mock Stock API:

```bash
MOCK_FAILURE_RATE=0 python3 data-pack_platform/mock_stock_api.py
```

Start the service. On startup it checks the Stock API, reporting files, and `draft_quotes.json`, then prices, checks stock, routes the sample drafts, and writes `outputs/routing_results.json`. The API listens on `http://localhost:3000`.

```bash
npm run dev
```

Run the tests:

```bash
npm test
npm run typecheck
```

People act on quotes over HTTP or the CLI:

```bash
curl -sS -X POST http://localhost:3000/login \
  -H "content-type: application/json" \
  -d '{"approverId":"S01"}'

curl -sS http://localhost:3000/approvals -H "X-Approver-Id: S01"

npm run cli -- login S01
npm run cli -- list --approver S01
npm run cli -- approve DQ-24101 --approver S01
npm run cli -- reject DQ-24101 --approver S01
```

## Approach

Each draft is priced from the read-only reporting CSVs. A valid contract price is used when one exists for that customer and part; otherwise the list price is used. An expired contract falls back to list price and flags the line. The draft `proposed_discount_pct` is applied on top of that price. Effective discount is `1 - net total / list total`.

Stock comes from the Stock API. The service records available, out of stock, not found, or unavailable after retries.

Routing uses the current rule version in Postgres: specialist discount 15%, manager discount 25%, net total limit US$ 25,000, confidence minimum 0.85, stock age 24 hours, export age 36 hours. A quote specialist reviews every quote first. After that review, a quote at or under 15% and under US$ 25,000 stays with the specialist. Over 15% up to 25%, or net total of US$ 25,000 or more, goes to the regional manager for the customer's region. Over 25% goes to the VP of Sales. If the required person is out of office, the backup from `approvers.csv` is used.

What was stubbed:

- Local mock Stock API instead of Ridgeline's hourly service
- Login with `approver_id` and `X-Approver-Id`, with no password or SSO
- No UI; review is HTTP and CLI
- Quote editing is not built; a person would reprice and reroute after an edit
- The service never writes to SAP and never sends a quote to a customer

The decision that matters most: a person still signs every quote. The specialist reviews first, and a manager or VP acts only after that when the policy requires it.

## Reliability

Stock API calls use a 2 second timeout and up to 3 attempts, with backoff of 200 ms then 400 ms, or `retry_after_seconds` when the API returns it. If retries are exhausted, the line is marked `stock_unavailable` and the quote stays with the specialist.

A stock reading older than 24 hours, or a reporting export older than 36 hours, is flagged as stale and sent to specialist review. Missing parts and out-of-stock parts are flagged the same way. The service does not invent stock or prices.

A draft with the same `rfq_id` and the same part and quantity lines within 24 hours is a duplicate. `DQ-24110` is a duplicate of `DQ-24102`. The duplicate does not open a second approval row.

Roles are checked on every list, approve, and reject. A specialist sees `pending_specialist` quotes routed to them. A manager or VP sees `pending_approver` quotes routed to them. Only the routed person can approve or reject. Every action is written to the terminal and the append-only audit log. If the audit write fails, the action fails.

## Production

```mermaid
flowchart TB
  draft[draft_quotes.json]
  sap[SAP system of record]
  reporting[(Reporting DB read only)]
  stock[Stock API]
  svc[Quote approval service]
  pg[(Postgres approvals audit rules)]
  people[Specialist manager backup or VP]
  customer[Customer]

  sap -.->|nightly export| reporting
  draft -->|read to process| svc
  reporting -->|prices and approvers| svc
  stock -->|GET with timeout and backoff| svc
  svc --> pg
  svc -->|queue| people
  people -->|CLI or HTTP| svc
  people -->|only a person sends| customer
```

**Deploy and Ridgeline systems**

- Run two copies of the same service behind an internal load balancer on Ridgeline's network.
- Read drafts from the extraction output, prices and approvers from the reporting export, and stock from the Stock API.
- Keep approvals, audit, and rule versions in Postgres. Do not load drafts into that database.
- Do not write to SAP. A person sends the approved quote to the customer.
- Keep secrets in environment variables. `.env.example` lists the names only.

**Monitor**

- Time from draft received to specialist sign-off, and from specialist sign-off to manager or VP decision.
- Queue age by specialist, region, and backup.
- Stock API timeout, retry, and unavailable rates.
- Stale stock and stale reporting export counts.
- Duplicate drafts and audit-write failures.

**Change approval rules without a code release**

- Keep the policy in Postgres as versioned rows: 15%, 25%, US$ 25,000, confidence 0.85, and the age limits.
- Processing always loads the current version, so a new row changes routing without a deploy.
- In production, only a regional manager or the VP would write that new version, with author and `effective_at`. Earlier versions stay readable.

**Two more weeks**

- Add SSO and a real session instead of `approver_id` in a header.
- Let a specialist edit a quote, then reprice and reroute it.
- Add a manager or VP path to publish a new rule version.
- Put the service behind the load balancer, with metrics and alerts for draft-to-approval time.
- Reprocess or hold quotes safely when a rule version changes.
