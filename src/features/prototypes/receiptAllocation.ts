import {
  addMoney,
  compareMoney,
  formatIndianRupees,
  subtractMoney,
} from "../../shared/lib/money";

export type ReceiptPaymentMode = "cash" | "upi" | "bank_transfer" | "cheque";

export type ReceiptInvoice = {
  id: string;
  number: string;
  customerId: string;
  invoiceDate: string;
  dueDate: string;
  total: string;
  balance: string;
  status: "draft" | "issued" | "cancelled";
  dueStatus?: "upcoming" | "pending" | "overdue" | null;
};

export type ReceiptDraft = {
  customerId: string;
  receiptDate: string;
  paymentMode: ReceiptPaymentMode;
  reference: string;
  amount: string;
  notes: string;
};

export type ReceiptFormErrors = Partial<
  Record<keyof ReceiptDraft | string, string>
>;

export type ReceiptAllocationSummary = {
  allocated: string;
  unallocated: string;
  status: "exact" | "advance" | "over";
};

export type OldestFirstResult = {
  allocations: Array<{ invoiceId: string; amount: string }>;
  advance: string;
};

const moneyInputPattern = /^\d+(?:\.\d{1,2})?$/;
const paymentModes = new Set<ReceiptPaymentMode>([
  "cash",
  "upi",
  "bank_transfer",
  "cheque",
]);

export function isValidMoneyInput(value: string): boolean {
  return moneyInputPattern.test(value);
}

export function validateReceiptAmount(value: string): string | undefined {
  if (!value.trim()) {
    return "Enter the receipt amount.";
  }
  if (!isValidMoneyInput(value)) {
    return "Enter a valid amount using digits and up to two decimals.";
  }
  if (compareMoney(value, "0") <= 0) {
    return "Receipt amount must be greater than zero.";
  }
  return undefined;
}

export function validateAllocationAmount(
  value: string,
  balance: string,
): string | undefined {
  if (!value.trim()) {
    return undefined;
  }
  if (!isValidMoneyInput(value) || compareMoney(value, "0") < 0) {
    return "Enter a valid non-negative amount using digits and up to two decimals.";
  }
  if (compareMoney(value, balance) > 0) {
    const formattedBalance = formatIndianRupees(balance).replace("₹ ", "");
    return `Cannot exceed balance of Rs ${formattedBalance}`;
  }
  return undefined;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function validateReceiptDraft(
  draft: ReceiptDraft,
  today: string,
): ReceiptFormErrors {
  const errors: ReceiptFormErrors = {};
  if (!draft.customerId) {
    errors.customerId = "Select a customer.";
  }
  if (!isCalendarDate(draft.receiptDate)) {
    errors.receiptDate = "Enter a valid receipt date.";
  } else if (draft.receiptDate > today) {
    errors.receiptDate = "Receipt date cannot be in the future.";
  }
  if (!paymentModes.has(draft.paymentMode)) {
    errors.paymentMode = "Select a valid payment mode.";
  }
  if (draft.paymentMode !== "cash" && !draft.reference.trim()) {
    errors.reference = "Reference is required for this payment mode.";
  }
  const amountError = validateReceiptAmount(draft.amount);
  if (amountError) {
    errors.amount = amountError;
  }
  return errors;
}

export function allocateOldestFirst(
  amount: string,
  invoices: ReceiptInvoice[],
): OldestFirstResult {
  const amountError = validateReceiptAmount(amount);
  if (amountError) {
    throw new TypeError(amountError);
  }

  let remaining = amount;
  const allocations: OldestFirstResult["allocations"] = [];
  const eligibleInvoices = invoices
    .filter(
      (invoice) =>
        invoice.status === "issued" && compareMoney(invoice.balance, "0") > 0,
    )
    .sort(
      (left, right) =>
        left.dueDate.localeCompare(right.dueDate) ||
        left.number.localeCompare(right.number),
    );

  for (const invoice of eligibleInvoices) {
    if (compareMoney(remaining, "0") <= 0) {
      break;
    }
    const allocated =
      compareMoney(remaining, invoice.balance) >= 0
        ? invoice.balance
        : remaining;
    allocations.push({ invoiceId: invoice.id, amount: allocated });
    remaining = subtractMoney(remaining, allocated);
  }

  return { allocations, advance: remaining };
}

export function summarize(
  amount: string,
  allocations: string[],
): ReceiptAllocationSummary {
  const amountError = validateReceiptAmount(amount);
  if (amountError) {
    throw new TypeError(amountError);
  }
  if (
    allocations.some(
      (allocation) =>
        !isValidMoneyInput(allocation) || compareMoney(allocation, "0") < 0,
    )
  ) {
    throw new TypeError("Allocations must be non-negative decimal amounts.");
  }

  const allocated = addMoney(...allocations);
  const unallocated = subtractMoney(amount, allocated);
  const comparison = compareMoney(unallocated, "0");
  return {
    allocated,
    unallocated,
    status: comparison === 0 ? "exact" : comparison > 0 ? "advance" : "over",
  };
}
