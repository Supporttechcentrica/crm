import type {
  AllocateAdvanceInput,
  DepositAccount,
  Payment,
  PaymentCursor,
  PaymentDataSource,
  PaymentMethod,
  ReceiptCreateInput,
} from "./paymentDataSource";
import type { outstandingCursorSchema } from "./paymentSchemas";
import { z } from "zod";
import { addMoney, subtractMoney } from "../../shared/lib/money";

const payments: Payment[] = [];

export class MockPaymentDataSource implements PaymentDataSource {
  async paymentMethods(): Promise<PaymentMethod[]> {
    return [
      { value: "upi", label: "UPI", is_active: true },
      { value: "bank_transfer", label: "Bank transfer", is_active: true },
      { value: "credit_card", label: "Credit card", is_active: true },
      { value: "cheque", label: "Cheque", is_active: true },
      { value: "cash", label: "Cash", is_active: true },
      { value: "other", label: "Other", is_active: true },
    ];
  }

  async list(
    _companyId: string,
    params: Record<string, string | undefined>,
  ): Promise<PaymentCursor> {
    let rows = [...payments].filter((row) =>
      params.direction ? row.direction === params.direction : true,
    );
    if (params.party_id)
      rows = rows.filter((row) => row.party_id === params.party_id);
    return { data: rows, next_cursor: null, prev_cursor: null };
  }
  async get(_companyId: string, id: string): Promise<Payment> {
    const payment = payments.find((row) => row.id === id);
    if (!payment) throw new Error("404");
    return payment;
  }
  async createReceipt(
    _companyId: string,
    input: ReceiptCreateInput,
  ): Promise<Payment> {
    const allocated = addMoney(
      ...(input.allocations ?? []).map((row) => row.amount),
    );
    const unallocated = subtractMoney(input.amount, allocated);
    const payment: Payment = {
      id: `mock-receipt-${payments.length + 1}`,
      number: `RC-${String(payments.length + 1).padStart(6, "0")}`,
      direction: "receipt",
      payment_date: input.payment_date,
      party_id: input.party_id,
      account_id: String(input.account_id),
      payment_method: input.payment_method,
      reference: input.reference,
      amount: input.amount,
      allocated_amount: allocated,
      unallocated_amount: unallocated,
      status: "posted",
      allocations: (input.allocations ?? []).map((row) => ({
        document_id: row.document_id,
        amount: row.amount,
      })),
      journal: { number: "JV-MOCK-000001", status: "posted" },
    };
    payments.unshift(payment);
    return payment;
  }
  async allocateAdvance(
    _companyId: string,
    id: string,
    input: AllocateAdvanceInput,
    key: string,
  ): Promise<Payment> {
    void key;
    const payment = payments.find((row) => row.id === id);
    if (!payment) throw new Error("404");
    const applied = addMoney(...input.allocations.map((row) => row.amount));
    payment.unallocated_amount = subtractMoney(
      payment.unallocated_amount ?? "0.00",
      applied,
    );
    payment.allocated_amount = addMoney(
      payment.allocated_amount ?? "0.00",
      applied,
    );
    payment.allocations = [
      ...(payment.allocations ?? []),
      ...input.allocations.map((row) => ({
        document_id: row.document_id,
        amount: row.amount,
      })),
    ];
    return { ...payment };
  }
  async outstanding(
    ...args: [string, Record<string, string | undefined>?, AbortSignal?]
  ): Promise<z.infer<typeof outstandingCursorSchema>> {
    void args;
    return { data: [], next_cursor: null, prev_cursor: null };
  }
  async depositAccounts(): Promise<DepositAccount[]> {
    return [
      {
        id: 1000,
        name: "Cash",
        code: "1000",
        type: "asset",
        is_active: true,
        is_group: false,
      },
      {
        id: 1010,
        name: "Bank",
        code: "1010",
        type: "asset",
        is_active: true,
        is_group: false,
      },
    ];
  }
}
