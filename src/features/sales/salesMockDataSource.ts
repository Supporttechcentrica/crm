import type {
  FinancialYear,
  SalesCreateInput,
  SalesCursor,
  SalesDataSource,
  SalesDocument,
  SalesListParams,
  SalesIssueResult,
  SalesShareCursor,
  SalesUpdateInput,
  SalesVariant,
  Warehouse,
} from "./salesDataSource";
import { salesDocumentTypeSchema } from "./salesSchemas";
import { allowedConversionTargets } from "./salesLogic";
import { ApiError } from "../../shared/api/httpClient";
import { listMockFinancialYears } from "../admin/financialYearsMockData";

const parties = [
  {
    id: "fake-party-1",
    display_name: "Sample Retail Customer",
    email: "mock@example.test",
    state_code: "27",
  },
  {
    id: "fake-party-2",
    display_name: "Sample Workshop",
    email: null,
    state_code: "29",
  },
];

const initialDocuments: SalesDocument[] = [
  {
    id: "fake-doc-1",
    document_type: "sales_invoice",
    status: "issued",
    document_number: "SI-2026-27-000001",
    document_date: "2026-11-23",
    due_date: "2026-12-23",
    financial_year_id: "fake-fy-1",
    party_id: parties[0].id,
    party: parties[0],
    place_of_supply: "27",
    supply_category: "domestic",
    lines: [
      {
        id: "fake-line-1",
        variant_id: "fake-variant-1",
        variant: {
          id: "fake-variant-1",
          name: "Sample Service Variant",
          sku: "SAMPLE-SVC",
          tracking_mode: "none",
        },
        description: "Mock service line",
        quantity: "1.000",
        unit_price: "1000.00",
        discount_percent: "0.00",
        hsn_sac_code: "998313",
        unit: "service",
        taxable_value: "1000.00",
        cgst_amount: "90.00",
        sgst_amount: "90.00",
        igst_amount: "0.00",
        cess_amount: "0.00",
        line_total: "1180.00",
      },
    ],
    totals: {
      subtotal: "1000.00",
      discount_total: "0.00",
      taxable_value: "1000.00",
      cgst_amount: "90.00",
      sgst_amount: "90.00",
      igst_amount: "0.00",
      cess_amount: "0.00",
      tax_total: "180.00",
      round_off: "0.00",
      grand_total: "1180.00",
    },
  },
];

let documents: SalesDocument[] = initialDocuments.map((item) => ({ ...item }));
const mockShares: import("./salesDataSource").SalesShare[] = [];

export function resetSalesMockData(): void {
  documents = initialDocuments.map((item) => ({ ...item }));
  mockShares.length = 0;
}

function matchesInvoiceStatus(
  row: SalesDocument,
  status: "paid" | "pending" | "overdue",
): boolean {
  if (row.status !== "issued") return false;
  const total = Number(row.totals?.grand_total ?? row.totals?.total ?? 0);
  const paid = Number(
    row.paid_amount ??
      (row.balance == null ? 0 : Math.max(0, total - Number(row.balance))),
  );
  const balance = Number(row.balance ?? Math.max(0, total - paid));
  const dueDate = row.due_date ?? row.document_date;

  if (status === "paid") return total > 0 && paid >= total;
  if (balance <= 0) return false;
  const overdue = dueDate < new Date().toISOString().slice(0, 10);
  return status === "overdue" ? overdue : !overdue;
}

export class MockSalesDataSource implements SalesDataSource {
  async list(
    _companyId: string,
    params: SalesListParams,
  ): Promise<SalesCursor> {
    let rows = [...documents];
    if (params.document_type && params.document_type !== "all")
      rows = rows.filter((row) => row.document_type === params.document_type);
    const status = params.status;
    if (status === "paid" || status === "pending" || status === "overdue") {
      rows = rows.filter((row) => matchesInvoiceStatus(row, status));
    } else if (status && status !== "all") {
      rows = rows.filter((row) => row.status === status);
    }
    if (params.party_id)
      rows = rows.filter((row) => row.party_id === params.party_id);
    return { data: rows, next_cursor: null, prev_cursor: null };
  }
  async get(_companyId: string, id: string): Promise<SalesDocument> {
    const found = documents.find((item) => item.id === id);
    if (!found) throw new Error("404");
    return found;
  }
  async create(
    _companyId: string,
    input: SalesCreateInput,
  ): Promise<SalesDocument> {
    const lines: SalesDocument["lines"] = input.lines.map((line, index) =>
      "item_name" in line
        ? {
            id: `fake-line-${index + 1}`,
            item_name: line.item_name,
            hsn_sac_code: line.hsn_sac_code,
            quantity: line.quantity,
            unit_price: line.unit_price,
            tax_inclusive: line.tax_inclusive,
            discount_percent: line.discount_percent,
            tax_rate_id: line.tax_rate_id,
            cess_rate_id: line.cess_rate_id,
            description: line.description,
          }
        : {
            id: `fake-line-${index + 1}`,
            variant_id: line.variant_id,
            quantity: line.quantity,
            unit_price: line.unit_price,
            discount_percent: line.discount_percent ?? "0.00",
            description: line.description,
          },
    );
    const created: SalesDocument = {
      id: `fake-doc-${documents.length + 1}`,
      document_type: input.document_type,
      status: "draft",
      document_date: input.document_date,
      due_date: input.due_date,
      financial_year_id: input.financial_year_id,
      copy_label:
        input.document_type === "sales_invoice" ? input.copy_label : undefined,
      copy_type:
        input.document_type === "sales_invoice" ? undefined : input.copy_type,
      party_id: input.party_id,
      party: parties.find((party) => party.id === input.party_id),
      place_of_supply: input.place_of_supply,
      supply_category: input.supply_category,
      warehouse_id: input.warehouse_id,
      reference: input.reference,
      notes: input.notes,
      terms: input.terms,
      lines,
      totals: {
        subtotal: "0.00",
        discount_total: "0.00",
        taxable_value: "0.00",
        grand_total: "0.00",
      },
    };
    documents = [created, ...documents];
    return created;
  }
  async update(
    _companyId: string,
    id: string,
    input: SalesUpdateInput,
  ): Promise<SalesDocument> {
    const index = documents.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("404");
    documents[index] = { ...documents[index], ...input };
    return documents[index];
  }
  async deleteDraft(_companyId: string, id: string): Promise<void> {
    documents = documents.filter((item) => item.id !== id);
  }
  async issue(
    _companyId: string,
    id: string,
    warehouseId?: string,
  ): Promise<SalesIssueResult> {
    const index = documents.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("404");
    documents[index] = {
      ...documents[index],
      status: "issued",
      document_number: `DOC-2026-27-${String(index + 1).padStart(6, "0")}`,
      ...(warehouseId ? { warehouse_id: warehouseId } : {}),
    };
    return {
      responseStatus: 200,
      document: documents[index],
    };
  }
  async convert(
    _companyId: string,
    id: string,
    input: Record<string, unknown>,
  ): Promise<SalesDocument> {
    const source = documents.find((item) => item.id === id);
    if (!source)
      throw new ApiError({
        status: 404,
        message: "The document was not found.",
      });
    const targetResult = salesDocumentTypeSchema.safeParse(input.document_type);
    if (
      source.status !== "issued" ||
      !targetResult.success ||
      !allowedConversionTargets(source.document_type).includes(
        targetResult.data,
      )
    ) {
      throw new ApiError({
        status: 409,
        message: "This document cannot be converted to that type.",
      });
    }
    const target = targetResult.data;
    const sourceLines = source.lines ?? [];
    const requestedLines = Array.isArray(input.lines)
      ? input.lines.filter(
          (line): line is Record<string, unknown> =>
            Boolean(line) && typeof line === "object",
        )
      : null;
    const converted: SalesDocument = {
      ...source,
      id: `fake-doc-${documents.length + 1}`,
      document_type: target,
      status: "draft",
      document_number: null,
      number: null,
      document_date:
        typeof input.document_date === "string"
          ? input.document_date
          : source.document_date,
      due_date:
        typeof input.due_date === "string" ? input.due_date : source.due_date,
      reference:
        typeof input.reference === "string"
          ? input.reference
          : source.reference,
      notes: typeof input.notes === "string" ? input.notes : source.notes,
      source_document_id: source.id,
      lines: requestedLines
        ? requestedLines.map((requested, index) => {
            const sourceLine = sourceLines.find(
              (line) => line.variant_id === String(requested.variant_id),
            );
            return {
              ...sourceLine,
              id: `fake-line-${index + 1}`,
              variant_id: String(requested.variant_id ?? ""),
              quantity: String(requested.quantity ?? "0"),
              ...(target === "sales_return"
                ? {}
                : {
                    unit_price: String(
                      requested.unit_price ?? sourceLine?.unit_price ?? "0",
                    ),
                  }),
            };
          })
        : sourceLines.map((line, index) => ({
            ...line,
            id: `fake-line-${index + 1}`,
          })),
      totals: {},
    };
    documents = [converted, ...documents];
    return converted;
  }
  async cancel(_companyId: string, id: string): Promise<SalesDocument> {
    const index = documents.findIndex((item) => item.id === id);
    if (index < 0)
      throw new ApiError({
        status: 404,
        message: "The document was not found.",
      });
    const existing = documents[index];
    if (
      existing.status !== "issued" ||
      !["sales_quote", "sales_order", "delivery_challan"].includes(
        existing.document_type,
      )
    ) {
      throw new ApiError({
        status: 409,
        message: "This document cannot be cancelled.",
      });
    }
    documents[index] = { ...documents[index], status: "cancelled" };
    return documents[index];
  }
  async listOpenFinancialYears(): Promise<FinancialYear[]> {
    return listMockFinancialYears().filter((year) => year.status === "open");
  }
  async listWarehouses(): Promise<Warehouse[]> {
    return [
      {
        id: "fake-warehouse-1",
        name: "Main mock warehouse",
        code: "MAIN",
        is_active: true,
      },
    ];
  }
  async listVariants(
    _companyId: string,
    productId: string,
  ): Promise<SalesVariant[]> {
    void _companyId;
    const variants: SalesVariant[] = [
      {
        id: "fake-variant-1",
        product_id: "fake-item-2",
        name: "Sample Consulting",
        sku: "SAMPLE-SVC",
        unit: "service",
        product_type: "service",
        tracking_mode: "none",
        tax_rate_id: null,
        product_name: "Sample consulting service",
        is_active: true,
      },
      {
        id: "fake-variant-2",
        product_id: "fake-item-1",
        name: "Sample Notebook",
        sku: "SAMPLE-NB",
        unit: "pcs",
        product_type: "product",
        tracking_mode: "none",
        tax_rate_id: "fake-tax-1",
        product_name: "Sample ledger notebook",
        is_active: true,
      },
      {
        id: "fake-variant-3",
        product_id: "fake-item-3",
        name: "Sample Batch Item",
        sku: "SAMPLE-BATCH",
        unit: "pcs",
        product_type: "product",
        tracking_mode: "batch",
        tax_rate_id: "fake-tax-1",
        product_name: "Sample tracked item",
        is_active: true,
      },
    ];
    return variants.filter((variant) => variant.product_id === productId);
  }
  async downloadPdf(): Promise<Blob> {
    return new Blob(["%PDF mock"], { type: "application/pdf" });
  }
  async email(
    _companyId: string,
    id: string,
    input: { email?: string },
  ): Promise<import("./salesDataSource").SalesShare> {
    const share = {
      id: `mock-share-${id}`,
      channel: "email",
      recipient: input.email ?? null,
      status: "queued",
      created_at: new Date().toISOString(),
    } as import("./salesDataSource").SalesShare;
    mockShares.unshift(share);
    return share;
  }
  async whatsapp(
    _companyId: string,
    _id: string,
    phone?: string,
  ): Promise<{ url: string }> {
    return {
      url: `https://wa.me/${(phone ?? "").replace(/[^\d]/g, "") || "919999999999"}`,
    };
  }
  async shares(): Promise<SalesShareCursor> {
    return { data: [...mockShares], next_cursor: null, prev_cursor: null };
  }
}
