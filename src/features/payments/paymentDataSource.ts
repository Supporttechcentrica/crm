import { z, type ZodType } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";
import {
  depositAccountSchema,
  outstandingCursorSchema,
  outstandingRowSchema,
  paymentCursorSchema,
  paymentSchema,
} from "./paymentSchemas";

export type Payment = z.infer<typeof paymentSchema>;
export type PaymentCursor = z.infer<typeof paymentCursorSchema>;
export type OutstandingRow = z.infer<typeof outstandingRowSchema>;
export type DepositAccount = z.infer<typeof depositAccountSchema>;

export type ReceiptCreateInput = {
  financial_year_id: string;
  payment_date: string;
  party_id: string;
  account_id: string;
  payment_method: "bank_transfer";
  reference: string;
  amount: string;
  allocations?: Array<{ document_id: string; amount: string }>;
};

export type AllocateAdvanceInput = {
  financial_year_id: string;
  allocation_date: string;
  allocations: Array<{ document_id: string; amount: string }>;
};

export interface PaymentDataSource {
  list(
    companyId: string,
    params: Record<string, string | undefined>,
    signal?: AbortSignal,
  ): Promise<PaymentCursor>;
  get(companyId: string, id: string, signal?: AbortSignal): Promise<Payment>;
  createReceipt(
    companyId: string,
    input: ReceiptCreateInput,
    key: string,
  ): Promise<Payment>;
  allocateAdvance(
    companyId: string,
    id: string,
    input: AllocateAdvanceInput,
  ): Promise<Payment>;
  outstanding(
    companyId: string,
    params: Record<string, string | undefined>,
    signal?: AbortSignal,
  ): Promise<z.infer<typeof outstandingCursorSchema>>;
  depositAccounts(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<DepositAccount[]>;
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

export class RealPaymentDataSource implements PaymentDataSource {
  async list(
    companyId: string,
    params: Record<string, string | undefined>,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params))
      if (value) query.set(key, value);
    const response = await apiRequest<unknown>(`/api/v1/payments?${query}`, {
      scope: "company",
      companyId,
      signal,
    });
    return unwrap(
      paymentCursorSchema,
      response,
      "The server returned a malformed payment list.",
    );
  }
  async get(companyId: string, id: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>(
      `/api/v1/payments/${encodeURIComponent(id)}`,
      { scope: "company", companyId, signal },
    );
    return unwrap(
      paymentSchema,
      response,
      "The server returned a malformed payment.",
    );
  }
  async createReceipt(
    companyId: string,
    input: ReceiptCreateInput,
    key: string,
  ) {
    const response = await apiRequest<unknown>(`/api/v1/payments/receipts`, {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(input),
    });
    return unwrap(
      paymentSchema,
      response,
      "The server returned a malformed receipt.",
    );
  }
  async allocateAdvance(
    companyId: string,
    id: string,
    input: AllocateAdvanceInput,
  ) {
    const response = await apiRequest<unknown>(
      `/api/v1/payments/${encodeURIComponent(id)}/allocations`,
      {
        scope: "company",
        companyId,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    return unwrap(
      paymentSchema,
      response,
      "The server returned a malformed allocation.",
    );
  }
  async outstanding(
    companyId: string,
    params: Record<string, string | undefined>,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params))
      if (value) query.set(key, value);
    const response = await apiRequest<unknown>(
      `/api/v1/payments/outstanding-aging?${query}`,
      { scope: "company", companyId, signal },
    );
    return unwrap(
      outstandingCursorSchema,
      response,
      "The server returned malformed outstanding invoices.",
    );
  }
  async depositAccounts(companyId: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>(
      `/api/v1/accounts?${new URLSearchParams({ type: "asset", is_active: "true", per_page: "100" })}`,
      { scope: "company", companyId, signal },
    );
    const envelope = z
      .object({
        data: z.union([
          z.array(depositAccountSchema),
          z.object({ data: z.array(depositAccountSchema) }).passthrough(),
        ]),
      })
      .passthrough()
      .safeParse(response);
    if (envelope.success) {
      const rows = Array.isArray(envelope.data.data)
        ? envelope.data.data
        : envelope.data.data.data;
      return rows.filter(
        (account) =>
          account.is_group !== true &&
          account.is_active !== false &&
          account.type === "asset",
      );
    }
    const bare = z.array(depositAccountSchema).safeParse(response);
    if (bare.success)
      return bare.data.filter(
        (account) =>
          account.is_group !== true &&
          account.is_active !== false &&
          account.type === "asset",
      );
    throw contractError("The server returned malformed deposit accounts.");
  }
}

export function isPaymentMockMode(): boolean {
  return !import.meta.env.PROD && import.meta.env.VITE_USE_MOCK_API === "true";
}
export async function getPaymentDataSource(): Promise<PaymentDataSource> {
  if (!import.meta.env.DEV || !isPaymentMockMode())
    return new RealPaymentDataSource();
  const module = await import("./paymentMockDataSource");
  return new module.MockPaymentDataSource();
}
