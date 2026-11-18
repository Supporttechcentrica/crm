import { addMoney, roundMoney } from "../../shared/lib/money";

export function validateInvoiceAmount(value: string): string | undefined {
  try {
    if (BigInt(roundMoney(value).replace(".", "")) <= 0n) {
      return "Invoice amount must be greater than zero.";
    }
    return undefined;
  } catch {
    return "Enter a valid invoice amount.";
  }
}

function minorUnits(value: string): bigint {
  return BigInt(roundMoney(value).replace(".", ""));
}

export function getReceiptAllocationSummary(
  receiptAmount: string,
  allocations: string[],
): { total: string; error?: string } {
  let total: string;
  try {
    if (minorUnits(receiptAmount) <= 0n) {
      return {
        total: "0.00",
        error: "Receipt amount must be greater than zero.",
      };
    }
    if (allocations.some((amount) => minorUnits(amount) < 0n)) {
      return { total: "0.00", error: "Allocations cannot be negative." };
    }
    total = addMoney(...allocations);
  } catch {
    return { total: "0.00", error: "Enter valid rupee amounts." };
  }

  if (minorUnits(total) > minorUnits(receiptAmount)) {
    return { total, error: "Allocations cannot exceed the receipt amount." };
  }
  return { total };
}
