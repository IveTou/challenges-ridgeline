import { randomUUID } from "node:crypto";
import { loadEnvFile } from "./load-env.js";
import { createApp } from "./http/app.js";
import { processDrafts } from "./service/process-drafts.js";
import { runStartupCheck } from "./service/startup-check.js";
import { writeAuditLog, writeTerminalLog } from "./service/audit-log.js";
import { FileDraftStore } from "./store/draft-store.js";
import { HttpStockClient } from "./store/http-stock-client.js";
import { createPool } from "./store/postgres/pool.js";
import { migrate } from "./store/postgres/migrate.js";
import { PostgresApprovalStore } from "./store/postgres/approval-store.js";
import { PostgresAuditStore } from "./store/postgres/audit-store.js";
import { PostgresRuleStore } from "./store/postgres/rule-store.js";
import { FileReportingStore } from "./store/reporting-store.js";
import { FileRoutingResultsStore } from "./store/routing-results-store.js";

loadEnvFile();

const PORT = 3000;
const HOST = "localhost";
const DEFAULT_NOW = "2026-10-12T09:30:00-05:00";
const DEFAULT_DATABASE_URL =
  "postgres://ridgeline:change-me@localhost:5433/ridgeline";

function terminal(line: string): void {
  console.log(line);
}

async function main(): Promise<void> {
  const nowIso = process.env.PROCESSING_NOW ?? DEFAULT_NOW;
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const pool = createPool(databaseUrl);
  const auditStore = new PostgresAuditStore(pool);
  const approvalStore = new PostgresApprovalStore(pool);
  const ruleStore = new PostgresRuleStore(pool);
  const routingResultsStore = new FileRoutingResultsStore(
    "outputs/routing_results.json",
  );
  const reportingStore = new FileReportingStore(
    process.env.REPORTING_DB_PATH ?? "data-pack_platform/reporting_db",
  );
  const draftStore = new FileDraftStore(
    process.env.DRAFT_QUOTES_PATH ?? "data-pack_platform/draft_quotes.json",
  );

  try {
    await migrate(pool);

    const stockClient = new HttpStockClient({
      baseUrl: process.env.STOCK_API_BASE_URL ?? "http://localhost:8080",
    });

    const ready = await runStartupCheck({
      stockClient,
      reportingStore,
      draftStore,
      auditStore,
      terminal,
      nowIso,
    });

    if (ready) {
      await processDrafts({
        draftStore,
        reportingStore,
        stockClient,
        auditStore,
        approvalStore,
        ruleStore,
        routingResultsStore,
        terminal,
        nowIso,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "startup failed";
    try {
      await writeAuditLog(auditStore, terminal, {
        id: randomUUID(),
        actor: "system",
        action: "startup.error",
        entityType: "system",
        entityId: null,
        occurredAt: nowIso,
        statusBefore: "starting",
        statusAfter: "failed",
        error: message,
        details: {},
      });
    } catch {
      writeTerminalLog(terminal, "Startup error", {
        actor: "system",
        action: "startup.error",
        occurredAt: nowIso,
        statusAfter: "failed",
        error: message,
      });
    }
  }

  const app = createApp({
    reportingStore,
    draftStore,
    approvalStore,
    ruleStore,
    auditStore,
    terminal,
    nowIso,
  });
  app.listen(PORT, HOST, () => {
    writeTerminalLog(terminal, "Server listening", {
      actor: "system",
      action: "server.listen",
      occurredAt: nowIso,
      statusAfter: "listening",
      host: HOST,
      port: PORT,
    });
  });
}

await main();
