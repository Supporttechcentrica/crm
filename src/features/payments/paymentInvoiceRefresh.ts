import {
  getSalesDataSource,
  publishSalesDocumentUpdated,
} from "../sales/salesDataSource";
import {
  getPaymentDataSource,
  type AllocateAdvanceInput,
  type Payment,
  type ReceiptCreateInput,
} from "./paymentDataSource";
import { getApiErrorMessage } from "../../shared/lib/userMessages";

type InvoiceAllocation = {
  document_id?: string;
  invoice_id?: string;
};

type MutationRefreshResult = {
  payment: Payment;
  refreshError?: unknown;
};

async function refreshAllocatedInvoices(
  companyId: string,
  allocations: InvoiceAllocation[],
): Promise<void> {
  const documentIds = [
    ...new Set(
      allocations
        .map((allocation) => allocation.document_id ?? allocation.invoice_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (documentIds.length === 0) return;

  const source = await getSalesDataSource();
  await Promise.all(
    documentIds.map(async (id) => {
      const document = await source.get(companyId, id);
      publishSalesDocumentUpdated(companyId, document);
    }),
  );
}

async function finishWithInvoiceRefresh(
  companyId: string,
  payment: Payment,
  allocations: InvoiceAllocation[],
): Promise<MutationRefreshResult> {
  try {
    await refreshAllocatedInvoices(companyId, allocations);
    return { payment };
  } catch (refreshError) {
    return { payment, refreshError };
  }
}

export async function createReceiptAndRefreshInvoices(
  companyId: string,
  input: ReceiptCreateInput,
  idempotencyKey: string,
): Promise<MutationRefreshResult> {
  const source = await getPaymentDataSource();
  const payment = await source.createReceipt(companyId, input, idempotencyKey);
  return finishWithInvoiceRefresh(companyId, payment, input.allocations ?? []);
}

export async function allocateAdvanceAndRefreshInvoices(
  companyId: string,
  paymentId: string,
  input: AllocateAdvanceInput,
  idempotencyKey: string,
): Promise<MutationRefreshResult> {
  const source = await getPaymentDataSource();
  const payment = await source.allocateAdvance(
    companyId,
    paymentId,
    input,
    idempotencyKey,
  );
  return finishWithInvoiceRefresh(companyId, payment, input.allocations);
}

export function invoiceRefreshErrorText(error: unknown): string {
  return getApiErrorMessage(
    error,
    "The invoice details could not be refreshed.",
  );
}
