import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { InvalidInputError } from "../domain/errors.js";
import { FileReportingStore } from "./reporting-store.js";

async function writeReportingFixture(dir: string): Promise<void> {
  await writeFile(
    path.join(dir, "products.csv"),
    'part_number,description,category,unit,list_price,status,replaced_by,primary_warehouse\nRL104165,"Deep groove ball bearing 6205-2RS, rubber sealed both sides",Bearings,EA,9.30,active,,DAL\n',
  );
  await writeFile(
    path.join(dir, "customers.csv"),
    "customer_id,name,region,pricing_tier\nC1002,Desert Sun Plastics,West,standard\n",
  );
  await writeFile(
    path.join(dir, "contract_prices.csv"),
    "customer_id,part_number,contract_price,valid_from,valid_to\nC1001,RL143309,2.54,2026-01-01,2026-12-31\n",
  );
  await writeFile(
    path.join(dir, "approvers.csv"),
    [
      "approver_id,name,role,region,backup_approver_id,out_of_office_from,out_of_office_to",
      "U02,Tom Becker,regional_manager,Central,U04,2026-10-12,2026-10-16",
      "S01,Maria Lopez,quote_specialist,ALL,S02,,",
      "",
    ].join("\n"),
  );
  await writeFile(
    path.join(dir, "export_metadata.json"),
    JSON.stringify({ exported_at: "2026-10-11T02:00:00-05:00" }),
  );
}

describe("FileReportingStore", () => {
  it("reads quoted CSV rows and export metadata", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "reporting-"));
    await writeReportingFixture(dir);

    const store = new FileReportingStore(dir);
    assert.equal(await store.exists(), true);
    const data = await store.load();
    assert.equal(data.products[0]?.partNumber, "RL104165");
    assert.equal(data.products[0]?.listPrice, 9.3);
    assert.equal(data.exportedAt, "2026-10-11T02:00:00-05:00");
    assert.equal(data.approvers[0]?.approverId, "U02");
    assert.equal(data.approvers[0]?.backupApproverId, "U04");
    assert.equal(data.approvers[0]?.outOfOfficeFrom, "2026-10-12");
    assert.equal(data.approvers[1]?.approverId, "S01");
    assert.equal(data.approvers[1]?.outOfOfficeFrom, null);
  });

  it("reads sample approvers.csv including Central backup dates", async () => {
    const store = new FileReportingStore("data-pack_platform/reporting_db");
    assert.equal(await store.exists(), true);
    const data = await store.load();
    const central = data.approvers.find((approver) => approver.approverId === "U02");
    const specialist = data.approvers.find(
      (approver) => approver.approverId === "S01",
    );
    assert.equal(data.approvers.length, 8);
    assert.equal(central?.role, "regional_manager");
    assert.equal(central?.backupApproverId, "U04");
    assert.equal(central?.outOfOfficeFrom, "2026-10-12");
    assert.equal(central?.outOfOfficeTo, "2026-10-16");
    assert.equal(specialist?.role, "quote_specialist");
    assert.equal(specialist?.backupApproverId, "S02");
  });

  it("rejects an invalid approver role", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "reporting-"));
    await writeReportingFixture(dir);
    await writeFile(
      path.join(dir, "approvers.csv"),
      "approver_id,name,role,region,backup_approver_id,out_of_office_from,out_of_office_to\nX01,Bad Role,intern,West,,,\n",
    );
    const store = new FileReportingStore(dir);
    await assert.rejects(() => store.load(), InvalidInputError);
  });

  it("reports missing reporting files as absent", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "reporting-"));
    const store = new FileReportingStore(dir);
    assert.equal(await store.exists(), false);
  });

  it("does not write reporting files", async () => {
    const store = new FileReportingStore("data-pack_platform/reporting_db");
    assert.equal("write" in store, false);
    assert.equal(typeof store.load, "function");
  });
});
