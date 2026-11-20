import { roundMoney } from "../../shared/lib/money";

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
