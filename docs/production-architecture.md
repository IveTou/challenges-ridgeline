# Quote approval service

One HTTP service and one Postgres database. About 4000 RFQs a week. The quotes are already drafts in `data-pack_platform/draft_quotes.json`. The service reads that file to process them. The file is not loaded into the database.

Two containers of the same service behind an internal load balancer, on Ridgeline's network. Secrets in environment variables, names in `.env.example`, values outside the repository.

```mermaid
flowchart TB
  draft[draft_quotes.json]
  sap[SAP system of record]
  reporting[(Reporting DB read only)]
  stock[Stock API]

  svc[Single service]

  pg[(Postgres - approvals audit rules)]
  people[Specialist manager or backup VP]
  cliente[Customer]

  sap -.->|IT nightly export| reporting
  draft -->|read to process| svc
  reporting -->|SELECT price and approvers| svc
  stock -->|GET timeout and backoff| svc
  svc --> pg
  svc -->|queue| people
  people -->|CLI or HTTP| svc
  people -->|only a person sends| cliente
```

The processing result (approval and audit) stays in Postgres until a person sends the quote. The draft itself stays in the JSON. The service does not write to SAP and does not send email.

## What each box covers

- **draft_quotes.json.** The quotes are already drafts. The service reads the file when it processes. There is no load of this file into Postgres and no draft POST.
- **Reporting DB.** Contract price (or list price) and the approver list, including who is out and the backup. An export older than 36 hours goes to the specialist. Read-only user. SAP feeds this export; the service does not talk to SAP.
- **Stock API.** `GET` with timeout and backoff. When retries are exhausted, stock is marked unavailable. A reading older than 24 hours also goes to the specialist. It does not block the queue and does not invent stock.
- **Service, step 1.** Valid contract price; an expired contract uses list price and flags the line.
- **Step 3.** The same `rfq_id` and the same lines within 24 hours do not open a second request. The policy is shown in the design; the implementation can be a stub, explained in the recording.
- **Step 4.** Rules in Postgres, versioned, with author and `effective_at`. Changing 15%, 25%, US$ 25,000, confidence 0.85, or the ages does not need a deploy. Only a regional manager or the VP writes the new version. At or under the limit, specialist. Above it, regional manager or VP. Backup if the owner is out. A line with confidence below 0.85 goes to the specialist first.
- **Step 5.** Login, list, approve, and reject are done by CLI or by HTTP. The CLI scripts live in `package.json`. Only the specialist or the routed approver acts.
- **Step 6.** Every system operation and every manual action records who, what, when, and the status before and after, on the terminal and in the audit log, including errors. If the audit write fails, the action fails.
- **Postgres.** Stores approvals, audit, and rule versions. The result of each processed draft goes here. The input JSON is not copied into the database.
- **Person → customer.** There is always a human sign-off. The service does not send the quote.

## Specifications

- **Who changes a rule.** Only a regional manager or the VP writes a new rule version. The specialist does not change a rule.
- **Startup check.** On start, the system checks that the Stock API responds, that the reporting data exists, and that `draft_quotes.json` exists. If any check fails, the error goes to the terminal and the audit log, and processing does not start.
- **Processing start.** After the check, the system starts by reading the draft quotes and processing each one.
- **Log and audit.** Every system operation and every manual action writes to the terminal and to the audit log, in a structured and simple form, including errors.
- **CLI and HTTP.** Login and approval are done by CLI and also by HTTP. The CLI scripts live in `package.json`. Both entries use the same rule: only the specialist or the routed approver acts.

## Build steps

### 1. Start Postgres

One database for approvals, audit, and rules. If the audit write fails, the action fails. Do not load the drafts into this database.

### 2. Check on startup

On start, call `GET /v1/health` on the Stock API and confirm that the reporting folder and `draft_quotes.json` exist. If anything fails, record the error on the terminal and in the audit log and do not process. If the check passes, the system continues to reading and processing.

### 3. Read the drafts

After the check, start the system by reading `data-pack_platform/draft_quotes.json` and processing each quote from the file. The JSON remains the source of the drafts. Processing each one is the price, stock, duplicate, and routing of the following steps.

### 4. Apply the price

Read reporting with a `SELECT`-only user. Use a valid contract price. An expired contract uses list price and flags the line. An export older than 36 hours goes to the specialist.

### 5. Check stock

`GET` the Stock API with timeout and retries. When they run out, mark stock unavailable. A reading older than 24 hours also goes to the specialist.

### 7. Route by the rule

Load the current version from Postgres (15%, 25%, US$ 25,000, confidence 0.85). At or under the limit, specialist. Above it, regional manager or VP, with a backup if the owner is out. Confidence below 0.85 goes to the specialist first. Changing a rule writes another version, with no deploy. Only a regional manager or the VP can write that version. The CLI login or the HTTP request user identifies who asked for the change.

### 8. List, approve, and reject

Login and approval are done by CLI and by HTTP. Register the CLI scripts in `package.json`. On HTTP, the service exposes the same actions: login, list the queue, approve, and reject. The specialist or the manager uses either entry. Only the specialist or the routed approver acts.

### 9. Write the audit

Every system operation and every manual action records who, what, when, and the status before and after. The same record goes to the terminal and the audit log, in a structured and simple format. Errors go into the same log. If the audit write fails, the action fails.

### 10. Publish the service

Two containers behind an internal load balancer. Secrets in environment variables. The service does not send email and does not write to SAP. A person sends the quote to the customer.
