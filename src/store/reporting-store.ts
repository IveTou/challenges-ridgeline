import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { approverSchema, type Approver } from "../domain/approver.js";
import {
  contractPriceSchema,
  customerSchema,
  exportMetadataSchema,
  productSchema,
  type ContractPrice,
  type Customer,
  type Product,
} from "../domain/reporting.js";
import { InvalidInputError } from "../domain/errors.js";
import { parseCsv } from "./csv.js";

export type ReportingData = {
  products: Product[];
  customers: Customer[];
  contracts: ContractPrice[];
  approvers: Approver[];
  exportedAt: string;
};

export interface ReportingStore {
  exists(): Promise<boolean>;
  load(): Promise<ReportingData>;
}

const requiredFiles = [
  "products.csv",
  "customers.csv",
  "contract_prices.csv",
  "approvers.csv",
  "export_metadata.json",
];

function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length === 0 ? null : trimmed;
}

function parseApprovers(text: string): Approver[] {
  try {
    return parseCsv(text).map((row) =>
      approverSchema.parse({
        approverId: row.approver_id,
        name: row.name,
        role: row.role,
        region: row.region,
        backupApproverId: emptyToNull(row.backup_approver_id),
        outOfOfficeFrom: emptyToNull(row.out_of_office_from),
        outOfOfficeTo: emptyToNull(row.out_of_office_to),
      }),
    );
  } catch {
    throw new InvalidInputError("approvers.csv is invalid");
  }
}

export class FileReportingStore implements ReportingStore {
  constructor(private readonly directory: string) {}

  async exists(): Promise<boolean> {
    try {
      await Promise.all(
        requiredFiles.map((file) => access(path.join(this.directory, file))),
      );
      return true;
    } catch {
      return false;
    }
  }

  async load(): Promise<ReportingData> {
    const products = parseCsv(
      await readFile(path.join(this.directory, "products.csv"), "utf8"),
    ).map((row) =>
      productSchema.parse({
        partNumber: row.part_number,
        listPrice: Number(row.list_price),
        status: row.status,
      }),
    );

    const customers = parseCsv(
      await readFile(path.join(this.directory, "customers.csv"), "utf8"),
    ).map((row) =>
      customerSchema.parse({
        customerId: row.customer_id,
        region: row.region,
        pricingTier: row.pricing_tier,
      }),
    );

    const contracts = parseCsv(
      await readFile(path.join(this.directory, "contract_prices.csv"), "utf8"),
    ).map((row) =>
      contractPriceSchema.parse({
        customerId: row.customer_id,
        partNumber: row.part_number,
        contractPrice: Number(row.contract_price),
        validFrom: row.valid_from,
        validTo: row.valid_to,
      }),
    );

    const approvers = parseApprovers(
      await readFile(path.join(this.directory, "approvers.csv"), "utf8"),
    );

    const metadataRaw = JSON.parse(
      await readFile(path.join(this.directory, "export_metadata.json"), "utf8"),
    ) as { exported_at?: string };
    const metadata = exportMetadataSchema.safeParse({
      exportedAt: metadataRaw.exported_at,
    });
    if (!metadata.success) {
      throw new InvalidInputError("export_metadata.json is invalid");
    }

    return {
      products,
      customers,
      contracts,
      approvers,
      exportedAt: metadata.data.exportedAt,
    };
  }
}
