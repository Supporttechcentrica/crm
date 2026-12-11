import { z, type ZodType } from "zod";
import {
  ApiError,
  apiRequest,
  newIdempotencyKey,
} from "../../shared/api/httpClient";
import {
  openFinancialYearSchema,
  salesCursorSchema,
  salesDocumentSchema,
  shareSchema,
  shareCursorSchema,
  salesTcsPreviewSchema,
  salesTdsPreviewSchema,
  warehouseSchema,
  salesVariantSchema,
} from "./salesSchemas";

export type SalesDocument = z.infer<typeof salesDocumentSchema>;
export const salesDocumentUpdatedEventName =
  "finance-crm:sales-document-updated";

export function publishSalesDocumentUpdated(
  companyId: string,
  document: SalesDocument,
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(salesDocumentUpdatedEventName, {
      detail: { companyId, document },
    }),
  );
}

export type SalesCursor = z.infer<typeof salesCursorSchema>;
export type FinancialYear = z.infer<typeof openFinancialYearSchema>;
export type Warehouse = z.infer<typeof warehouseSchema>;
export type SalesVariant = z.infer<typeof salesVariantSchema>;
export type SalesShareCursor = z.infer<typeof shareCursorSchema>;
export type SalesShare = z.infer<typeof shareCursorSchema>["data"][number];
export const salesApprovalSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    status: z.string(),
  })
  .passthrough();
export type SalesApproval = z.infer<typeof salesApprovalSchema>;
export type SalesIssueResult =
  | { responseStatus: 200; document: SalesDocument }
  | {
      responseStatus: 202;
      document: SalesDocument;
      approval: SalesApproval;
    };

const salesIssueResponseSchema = z
  .object({
    data: salesDocumentSchema,
    approval: salesApprovalSchema.optional(),
  })
  .passthrough();

export type SalesListParams = {
  document_type?: SalesDocument["document_type"] | "all";
  status?:
    | SalesDocument["status"]
    | "paid"
    | "partially_paid"
    | "unpaid"
    | "upcoming"
    | "pending"
    | "overdue"
    | "all";
  party_id?: string;
  from_date?: string;
  to_date?: string;
  per_page?: number;
  cursor?: string;
};

function isPersistedInvoiceStatusFilter(
  status: SalesListParams["status"],
): boolean {
  return (
    status === "paid" ||
    status === "partially_paid" ||
    status === "unpaid" ||
    status === "upcoming" ||
    status === "pending" ||
    status === "overdue"
  );
}

type SalesCreateCommon = {
  financial_year_id: string;
  document_date: string;
  due_date?: string;
  party_id: string;
  place_of_supply: string;
  supply_category: "domestic" | "export" | "sez";
  warehouse_id?: string;
  reference?: string;
  notes?: string;
  terms?: string;
};

type SalesManualLineInput = {
  item_name: string;
  hsn_sac_code?: string;
  quantity: string;
  unit_price: string;
  tax_inclusive?: boolean;
  description?: string;
  discount_percent?: string;
  tax_rate_id?: string;
  cess_rate_id?: string;
};

type CatalogLineInput = {
  variant_id: string;
  quantity: string;
  unit_price: string;
  tax_inclusive?: boolean;
  description?: string;
  discount_percent?: string;
  tax_rate_id?: string;
  cess_rate_id?: string;
  batch_number?: string;
  expiry_date?: string;
  serial_numbers?: string[];
};

export type SalesCreateInput = SalesCreateCommon &
  (
    | {
        document_type: "sales_invoice";
        copy_label: string;
        tds_rate_id?: string;
        tcs_rate_id?: string;
        lines: SalesManualLineInput[];
      }
    | {
        document_type: "sales_quote" | "sales_proforma";
        copy_type?: "original" | "duplicate" | "triplicate";
        lines: SalesManualLineInput[];
      }
    | {
        document_type: "sales_order";
        copy_type?: "original" | "duplicate" | "triplicate";
        lines: Array<SalesManualLineInput | CatalogLineInput>;
      }
    | {
        document_type: Exclude<
          SalesDocument["document_type"],
          "sales_invoice" | "sales_quote" | "sales_proforma" | "sales_order"
        >;
        copy_type?: "original" | "duplicate" | "triplicate";
        lines: CatalogLineInput[];
      }
  );

export type SalesTdsPreviewInput = Pick<
  SalesCreateCommon,
  "document_date" | "supply_category"
> & {
  tds_rate_id: string;
  lines: SalesManualLineInput[];
  addons: [];
};
export type SalesTdsPreview = z.infer<typeof salesTdsPreviewSchema>;
export type SalesTcsPreviewInput = Pick<SalesCreateCommon, "document_date"> & {
  tcs_rate_id: string;
  lines: SalesManualLineInput[];
};
export type SalesTcsPreview = z.infer<typeof salesTcsPreviewSchema>;

type SalesUpdateLineInput = SalesManualLineInput | CatalogLineInput;

export type SalesUpdateInput = Partial<
  Omit<SalesCreateCommon, "financial_year_id">
> & {
  copy_label?: string;
  copy_type?: "original" | "duplicate" | "triplicate";
  tds_rate_id?: string;
  tcs_rate_id?: string | null;
  lines?: SalesUpdateLineInput[];
};

export interface SalesDataSource {
  list(
    companyId: string,
    params: SalesListParams,
    signal?: AbortSignal,
  ): Promise<SalesCursor>;
  get(
    companyId: string,
    id: string,
    signal?: AbortSignal,
  ): Promise<SalesDocument>;
  create(
    companyId: string,
    input: SalesCreateInput,
    idempotencyKey: string,
  ): Promise<SalesDocument>;
  previewTds(
    companyId: string,
    input: SalesTdsPreviewInput,
    signal?: AbortSignal,
  ): Promise<SalesTdsPreview>;
  previewTcs(
    companyId: string,
    input: SalesTcsPreviewInput,
    signal?: AbortSignal,
  ): Promise<SalesTcsPreview>;
  update(
    companyId: string,
    id: string,
    input: SalesUpdateInput,
  ): Promise<SalesDocument>;
  deleteDraft(companyId: string, id: string): Promise<void>;
  issue(
    companyId: string,
    id: string,
    warehouseId?: string,
  ): Promise<SalesIssueResult>;
  convert(
    companyId: string,
    id: string,
    input: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<SalesDocument>;
  cancel(companyId: string, id: string): Promise<SalesDocument>;
  listOpenFinancialYears(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<FinancialYear[]>;
  listWarehouses(companyId: string, signal?: AbortSignal): Promise<Warehouse[]>;
  listVariants(
    companyId: string,
    productId: string,
    signal?: AbortSignal,
  ): Promise<SalesVariant[]>;
  downloadPdf(companyId: string, id: string): Promise<Blob>;
  email(
    companyId: string,
    id: string,
    input: { email?: string },
    idempotencyKey: string,
  ): Promise<SalesShare>;
  whatsapp(
    companyId: string,
    id: string,
    phone?: string,
    signal?: AbortSignal,
  ): Promise<{ url: string }>;
  shares(
    companyId: string,
    id: string,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<SalesShareCursor>;
}

function contractError(message: string): ApiError {
  return new ApiError({ status: 502, kind: "contract", message });
}

function unwrap<T>(schema: ZodType<T>, value: unknown, message: string): T {
  const direct = schema.safeParse(value);
  if (direct.success) return direct.data;
  if (value && typeof value === "object" && "data" in value) {
    const wrapped = schema.safeParse((value as { data: unknown }).data);
    if (wrapped.success) return wrapped.data;
  }
  throw contractError(message);
}

function cursorPayload<T>(
  schema: ZodType<T>,
  value: unknown,
  message: string,
): T {
  const direct = schema.safeParse(value);
  if (direct.success) return direct.data;
  if (value && typeof value === "object" && "data" in value) {
    const nested = (value as { data: unknown }).data;
    const wrapped = schema.safeParse(nested);
    if (wrapped.success) return wrapped.data;
  }
  throw contractError(message);
}

export class RealSalesDataSource implements SalesDataSource {
  async list(companyId: string, params: SalesListParams, signal?: AbortSignal) {
    if (
      params.document_type === "sales_invoice" ||
      isPersistedInvoiceStatusFilter(params.status) ||
      (params.document_type === undefined &&
        params.status !== undefined &&
        params.status !== "all")
    ) {
      const query = new URLSearchParams();
      if (params.status && params.status !== "all")
        query.set("status", params.status);
      if (params.party_id) query.set("party_id", params.party_id);
      if (params.from_date) query.set("from_date", params.from_date);
      if (params.to_date) query.set("to_date", params.to_date);
      query.set("per_page", String(params.per_page ?? 25));
      if (params.cursor) query.set("cursor", params.cursor);
      const response = await apiRequest<unknown>(`/api/v1/invoices?${query}`, {
        scope: "company",
        companyId,
        signal,
      });
      return cursorPayload(
        salesCursorSchema,
        response,
        "The server returned a malformed invoice list.",
      );
    }

    const query = new URLSearchParams();
    if (params.document_type && params.document_type !== "all")
      query.set("document_type", params.document_type);
    if (params.status && params.status !== "all")
      query.set("status", params.status);
    if (params.party_id) query.set("party_id", params.party_id);
    if (params.from_date) query.set("from_date", params.from_date);
    if (params.to_date) query.set("to_date", params.to_date);
    query.set("per_page", String(params.per_page ?? 25));
    if (params.cursor) query.set("cursor", params.cursor);
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents?${query}`,
      { scope: "company", companyId, signal },
    );
    return cursorPayload(
      salesCursorSchema,
      response,
      "The server returned a malformed sales document list.",
    );
  }
  async get(companyId: string, id: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}`,
      { scope: "company", companyId, signal },
    );
    return unwrap(
      salesDocumentSchema,
      response,
      "The server returned a malformed sales document.",
    );
  }
  async create(
    companyId: string,
    input: SalesCreateInput,
    idempotencyKey: string,
  ) {
    const response = await apiRequest<unknown>("/api/v1/sales/documents", {
      scope: "company",
      companyId,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(input),
    });
    return unwrap(
      salesDocumentSchema,
      response,
      "The server returned a malformed sales document.",
    );
  }
  async previewTds(
    companyId: string,
    input: SalesTdsPreviewInput,
    signal?: AbortSignal,
  ) {
    const response = await apiRequest<unknown>("/api/v1/sales/tds-preview", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
    return unwrap(
      salesTdsPreviewSchema,
      response,
      "The server returned a malformed TDS preview.",
    );
  }
  async previewTcs(
    companyId: string,
    input: SalesTcsPreviewInput,
    signal?: AbortSignal,
  ) {
    const response = await apiRequest<unknown>("/api/v1/sales/tcs-preview", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
    return unwrap(
      salesTcsPreviewSchema,
      response,
      "The server returned a malformed TCS preview.",
    );
  }
  async update(companyId: string, id: string, input: SalesUpdateInput) {
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}`,
      {
        scope: "company",
        companyId,
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    return unwrap(
      salesDocumentSchema,
      response,
      "The server returned a malformed sales document.",
    );
  }
  async deleteDraft(companyId: string, id: string) {
    await apiRequest<void>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}`,
      { scope: "company", companyId, method: "DELETE" },
    );
  }
  async issue(
    companyId: string,
    id: string,
    warehouseId?: string,
  ): Promise<SalesIssueResult> {
    let responseStatus = 0;
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}/issue`,
      {
        scope: "company",
        companyId,
        method: "POST",
        ...(warehouseId
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ warehouse_id: warehouseId }),
            }
          : {}),
        onResponse: (result) => {
          responseStatus = result.status;
        },
      },
    );
    const parsed = salesIssueResponseSchema.safeParse(response);
    if (!parsed.success) {
      throw contractError("The server returned a malformed issue response.");
    }
    if (
      responseStatus === 200 &&
      parsed.data.data.status === "issued" &&
      parsed.data.data.document_number
    ) {
      return {
        responseStatus: 200,
        document: parsed.data.data,
      };
    }
    if (
      responseStatus === 202 &&
      parsed.data.data.status === "draft" &&
      parsed.data.data.approval_status === "pending" &&
      parsed.data.approval?.status === "pending"
    ) {
      return {
        responseStatus: 202,
        document: parsed.data.data,
        approval: parsed.data.approval,
      };
    }
    throw contractError("The server returned an invalid issue response.");
  }
  async convert(
    companyId: string,
    id: string,
    input: Record<string, unknown>,
    idempotencyKey: string,
  ) {
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}/convert`,
      {
        scope: "company",
        companyId,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(input),
      },
    );
    return unwrap(
      salesDocumentSchema,
      response,
      "The server returned a malformed converted document.",
    );
  }
  async cancel(companyId: string, id: string) {
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}/cancel`,
      { scope: "company", companyId, method: "POST" },
    );
    const cancelled = unwrap(
      salesDocumentSchema,
      response,
      "The server returned a malformed cancelled document.",
    );
    if (cancelled.status !== "cancelled") {
      throw contractError("The server did not cancel the document.");
    }
    return cancelled;
  }
  async listOpenFinancialYears(companyId: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>(
      "/api/v1/financial-years?status=open",
      { scope: "company", companyId, signal },
    );
    const envelope = z
      .object({ data: z.array(openFinancialYearSchema) })
      .safeParse(response);
    if (envelope.success)
      return envelope.data.data.filter((year) => year.status === "open");
    const direct = z.array(openFinancialYearSchema).safeParse(response);
    if (direct.success)
      return direct.data.filter((year) => year.status === "open");
    throw contractError(
      "The server returned a malformed financial-year response.",
    );
  }
  async listWarehouses(companyId: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>(
      "/api/v1/warehouses?is_active=true&per_page=100",
      { scope: "company", companyId, signal },
    );
    const envelope = z
      .object({ data: z.array(warehouseSchema) })
      .safeParse(response);
    if (envelope.success) return envelope.data.data;
    const direct = z.array(warehouseSchema).safeParse(response);
    if (direct.success) return direct.data;
    throw contractError("The server returned a malformed warehouse response.");
  }
  async listVariants(
    companyId: string,
    productId: string,
    signal?: AbortSignal,
  ) {
    const response = await apiRequest<unknown>(
      `/api/v1/products/${encodeURIComponent(productId)}/variants`,
      { scope: "company", companyId, signal },
    );
    const array = z.array(salesVariantSchema).safeParse(response);
    if (array.success)
      return array.data.map((variant) => ({
        ...variant,
        product_id: productId,
      }));
    if (response && typeof response === "object" && "data" in response) {
      const data = (response as { data: unknown }).data;
      const nested = z.array(salesVariantSchema).safeParse(data);
      if (nested.success)
        return nested.data.map((variant) => ({
          ...variant,
          product_id: productId,
        }));
    }
    throw contractError("The server returned a malformed variant response.");
  }
  async downloadPdf(companyId: string, id: string) {
    return apiRequest<Blob>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}/pdf`,
      {
        scope: "company",
        companyId,
        parseJson: false,
        parseBlob: true,
      },
    );
  }
  async email(
    companyId: string,
    id: string,
    input: { email?: string },
    idempotencyKey: string,
  ) {
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}/email`,
      {
        scope: "company",
        companyId,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(input),
      },
    );
    return unwrap(
      shareSchema,
      response,
      "The server returned a malformed queued delivery.",
    );
  }
  async whatsapp(
    companyId: string,
    id: string,
    phone?: string,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams();
    if (phone) query.set("phone", phone);
    const suffix = query.size > 0 ? `?${query}` : "";
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}/whatsapp-share${suffix}`,
      { scope: "company", companyId, signal },
    );
    const schema = z.object({ url: z.string() }).passthrough();
    return unwrap(
      schema,
      response,
      "The server returned a malformed WhatsApp share response.",
    );
  }
  async shares(
    companyId: string,
    id: string,
    cursor?: string,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({ per_page: "25" });
    if (cursor) query.set("cursor", cursor);
    const response = await apiRequest<unknown>(
      `/api/v1/sales/documents/${encodeURIComponent(id)}/shares?${query}`,
      { scope: "company", companyId, signal },
    );
    return cursorPayload(
      shareCursorSchema,
      response,
      "The server returned a malformed shares response.",
    );
  }
}

export function isSalesMockMode(): boolean {
  return !import.meta.env.PROD && import.meta.env.VITE_USE_MOCK_API === "true";
}

export async function getSalesDataSource(): Promise<SalesDataSource> {
  if (!import.meta.env.DEV || !isSalesMockMode())
    return new RealSalesDataSource();
  const module = await import("./salesMockDataSource");
  return new module.MockSalesDataSource();
}

export { newIdempotencyKey };
