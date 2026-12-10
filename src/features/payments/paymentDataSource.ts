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

const paymentMethodSchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional(),
    value: z.string().min(1),
    label: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    display_name: z.string().nullable().optional(),
    is_active: z.boolean().optional(),
    deposit_account_id: z.union([z.string(), z.number()]).nullable().optional(),
    deposit_account: depositAccountSchema.nullable().optional(),
  })
  .passthrough();
const paymentMethodsResponseSchema = z.union([
  z.array(paymentMethodSchema),
  z.object({ data: z.array(paymentMethodSchema) }).passthrough(),
  z
    .object({
      data: z.object({ data: z.array(paymentMethodSchema) }).passthrough(),
    })
    .passthrough(),
]);

export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export type ReceiptCreateInput = {
  financial_year_id: string;
  payment_date: string;
  party_id: string;
  account_id: number;
  payment_method: string;
  reference: string;
  allocations: Array<{ document_id: string; amount: string }>;
};

export type PaymentAccountCreateInput = {
  code: string;
  name: string;
};

export interface PaymentDataSource {
  paymentMethods(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<PaymentMethod[]>;
  list(
    companyId: string,
    params: Record<string, string | undefined>,
    signal?: AbortSignal,
  ): Promise<PaymentCursor>;
  listPartyPayments(
    companyId: string,
    partyId: string,
    partyType: "customer" | "vendor",
    direction: "receipt" | "payment",
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<PaymentCursor>;
  get(companyId: string, id: string, signal?: AbortSignal): Promise<Payment>;
  createReceipt(
    companyId: string,
    input: ReceiptCreateInput,
    key: string,
  ): Promise<Payment>;
  outstanding(
    companyId: string,
    params: Record<string, string | undefined>,
    signal?: AbortSignal,
  ): Promise<z.infer<typeof outstandingCursorSchema>>;
  outstandingInvoices(
    companyId: string,
    partyId: string,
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
  async paymentMethods(companyId: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ is_active: "true", per_page: "100" });
    const response = await apiRequest<unknown>(
      `/api/v1/payment-methods?${query}`,
      { scope: "company", companyId, signal },
    );
    const parsed = paymentMethodsResponseSchema.safeParse(response);
    if (!parsed.success)
      throw contractError("The server returned malformed payment methods.");
    const methods = Array.isArray(parsed.data)
      ? parsed.data
      : Array.isArray(parsed.data.data)
        ? parsed.data.data
        : parsed.data.data.data;
    return methods.filter((method) => method.is_active !== false);
  }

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
  async listPartyPayments(
    companyId: string,
    partyId: string,
    partyType: "customer" | "vendor",
    direction: "receipt" | "payment",
    cursor?: string,
    signal?: AbortSignal,
  ) {
    return this.list(
      companyId,
      {
        direction,
        party_id: partyId,
        party_type: partyType,
        per_page: "100",
        cursor,
      },
      signal,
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
  async outstandingInvoices(
    companyId: string,
    partyId: string,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({
      party_id: partyId,
      status: "issued",
      outstanding: "1",
    });
    const response = await apiRequest<unknown>(`/api/v1/invoices?${query}`, {
      scope: "company",
      companyId,
      signal,
    });
    return unwrap(
      outstandingCursorSchema,
      response,
      "The server returned malformed outstanding invoices.",
    );
  }
  async depositAccounts(companyId: string, signal?: AbortSignal) {
    const query = new URLSearchParams({
      type: "asset",
      is_active: "true",
      is_payment_account: "true",
      per_page: "100",
    });
    const response = await apiRequest<unknown>(`/api/v1/accounts?${query}`, {
      scope: "company",
      companyId,
      signal,
    });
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
          account.is_payment_account === true &&
          account.is_group !== true &&
          account.is_active !== false &&
          account.type === "asset",
      );
    }
    const bare = z.array(depositAccountSchema).safeParse(response);
    if (bare.success)
      return bare.data.filter(
        (account) =>
          account.is_payment_account === true &&
          account.is_group !== true &&
          account.is_active !== false &&
          account.type === "asset",
      );
    throw contractError("The server returned malformed deposit accounts.");
  }

  async createPaymentAccount(
    companyId: string,
    input: PaymentAccountCreateInput,
  ) {
    await apiRequest<unknown>("/api/v1/accounts", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...input,
        type: "asset",
        is_group: false,
        is_payment_account: true,
      }),
    });
  }

  async updatePaymentMethodDepositAccount(
    companyId: string,
    methodId: string | number,
    accountId: number,
  ) {
    await apiRequest<unknown>(
      `/api/v1/payment-methods/${encodeURIComponent(String(methodId))}`,
      {
        scope: "company",
        companyId,
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deposit_account_id: accountId }),
      },
    );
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
