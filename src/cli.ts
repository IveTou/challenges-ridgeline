import { pathToFileURL } from "node:url";
import { InvalidInputError } from "./domain/errors.js";
import { loadEnvFile } from "./load-env.js";
import {
  approveDraft,
  listApprovals,
  rejectDraft,
  type ApprovalQueueDeps,
} from "./service/approval-queue.js";
import { login, type AuthDeps } from "./service/auth.js";
import { FileDraftStore } from "./store/draft-store.js";
import { createPool } from "./store/postgres/pool.js";
import { PostgresApprovalStore } from "./store/postgres/approval-store.js";
import { PostgresAuditStore } from "./store/postgres/audit-store.js";
import { PostgresRuleStore } from "./store/postgres/rule-store.js";
import { FileReportingStore } from "./store/reporting-store.js";

const DEFAULT_NOW = "2026-10-12T09:30:00-05:00";
const DEFAULT_DATABASE_URL =
  "postgres://ridgeline:change-me@localhost:5433/ridgeline";

export type CliDeps = AuthDeps & ApprovalQueueDeps;

export type CliResult = {
  exitCode: number;
  output: string;
};

function readFlag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) {
    return undefined;
  }
  return args[index + 1];
}

function requireApproverFlag(args: string[]): string {
  const approverId = readFlag(args, "--approver");
  if (!approverId) {
    throw new InvalidInputError("--approver is required");
  }
  return approverId;
}

export async function runCli(
  args: string[],
  deps: CliDeps,
): Promise<CliResult> {
  try {
    const [command, second] = args;
    if (command === "login") {
      if (!second) {
        throw new InvalidInputError("login requires an approver id");
      }
      const approver = await login(deps, second);
      return {
        exitCode: 0,
        output: JSON.stringify({
          approverId: approver.approverId,
          name: approver.name,
          role: approver.role,
          region: approver.region,
        }),
      };
    }

    if (command === "list") {
      const approvals = await listApprovals(deps, requireApproverFlag(args));
      return { exitCode: 0, output: JSON.stringify(approvals) };
    }

    if (command === "approve" || command === "reject") {
      if (!second) {
        throw new InvalidInputError(`${command} requires a draft id`);
      }
      const approverId = requireApproverFlag(args);
      const approval =
        command === "approve"
          ? await approveDraft(deps, approverId, second)
          : await rejectDraft(deps, approverId, second);
      return { exitCode: 0, output: JSON.stringify(approval) };
    }

    throw new InvalidInputError(
      "usage: login <approverId> | list --approver <id> | approve <draftId> --approver <id> | reject <draftId> --approver <id>",
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "cli failed";
    return { exitCode: 1, output: message };
  }
}

async function main(): Promise<void> {
  loadEnvFile();
  const nowIso = process.env.PROCESSING_NOW ?? DEFAULT_NOW;
  const pool = createPool(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
  const deps: CliDeps = {
    reportingStore: new FileReportingStore(
      process.env.REPORTING_DB_PATH ?? "data-pack_platform/reporting_db",
    ),
    draftStore: new FileDraftStore(
      process.env.DRAFT_QUOTES_PATH ?? "data-pack_platform/draft_quotes.json",
    ),
    approvalStore: new PostgresApprovalStore(pool),
    ruleStore: new PostgresRuleStore(pool),
    auditStore: new PostgresAuditStore(pool),
    terminal: (line) => {
      console.error(line);
    },
    nowIso,
  };

  try {
    const result = await runCli(process.argv.slice(2), deps);
    if (result.exitCode === 0) {
      console.log(result.output);
    } else {
      console.error(result.output);
    }
    process.exitCode = result.exitCode;
  } finally {
    await pool.end();
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  await main();
}
