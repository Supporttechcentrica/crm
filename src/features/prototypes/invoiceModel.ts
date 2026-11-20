import {
  addMoney,
  compareMoney,
  multiplyMoney,
  percentageOfMoney,
  roundMoney,
  roundMoneyToNearestRupee,
  splitMoneyInHalf,
  subtractMoney,
} from "../../shared/lib/money";

export const SAMPLE_TAX_RATES = ["0", "5", "12", "18", "28"] as const;
export type SampleTaxRate = (typeof SAMPLE_TAX_RATES)[number];

export type InvoiceStatus = "draft" | "issued" | "cancelled";

export type InvoiceLineDraft = {
  id: string;
  item: string;
  hsnSac: string;
  quantity: string;
  rate: string;
  discountPercent: string;
  taxRate: string;
};

export type InvoiceDraft = {
  customerId: string;
  invoiceDate: string;
  dueDate: string;
  paymentTerms: string;
  reference: string;
  notes: string;
  terms: string;
  lines: InvoiceLineDraft[];
};

export type InvoiceLineCalculation = {
  gross: string;
  discount: string;
  taxable: string;
  tax: string;
  amount: string;
};

export type InvoiceSummary = {
  intraState: boolean;
  subtotal: string;
  discount: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  roundOff: string;
  total: string;
  totalInWords: string;
};

export type InvoiceFieldErrors = Record<string, string>;

const numberWords = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const tensWords = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];
const indianGroups = ["", "Thousand", "Lakh", "Crore", "Arab", "Kharab"];

function minorUnits(value: string): bigint {
  return BigInt(roundMoney(value).replace(".", ""));
}

function wordsBelowThousand(value: number): string {
  const words: string[] = [];
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  if (hundreds > 0) words.push(`${numberWords[hundreds]} Hundred`);
  if (remainder >= 20) {
    words.push(tensWords[Math.floor(remainder / 10)]);
    if (remainder % 10 > 0) words.push(numberWords[remainder % 10]);
  } else if (remainder > 0) {
    words.push(numberWords[remainder]);
  }
  return words.join(" ");
}

function wordsIndianInteger(value: bigint): string {
  if (value === 0n) return "Zero";
  const groups: number[] = [];
  groups.push(Number(value % 1000n));
  let remainder = value / 1000n;
  while (remainder > 0n) {
    groups.push(Number(remainder % 100n));
    remainder /= 100n;
  }

  const parts: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) continue;
    const groupWords = wordsBelowThousand(group);
    const groupName = indianGroups[index] ?? `10^${index * 2 + 1}`;
    parts.push([groupWords, groupName].filter(Boolean).join(" "));
  }
  return parts.join(" ");
}

export function amountInIndianWords(value: string): string {
  const paise = minorUnits(value);
  const sign = paise < 0n ? "Minus " : "";
  const absolute = paise < 0n ? -paise : paise;
  const rupees = absolute / 100n;
  const paisePart = Number(absolute % 100n);
  const rupeeWords = wordsIndianInteger(rupees);
  const paiseWords =
    paisePart > 0 ? ` and Paise ${wordsIndianInteger(BigInt(paisePart))}` : "";
  return `${sign}Rupees ${rupeeWords}${paiseWords} Only`;
}

export function calculateInvoiceLine(
  line: InvoiceLineDraft,
): InvoiceLineCalculation {
  const gross = multiplyMoney(line.quantity, line.rate);
  const discount = percentageOfMoney(gross, line.discountPercent);
  const taxable = subtractMoney(gross, discount);
  const tax = percentageOfMoney(taxable, line.taxRate);
  return {
    gross,
    discount,
    taxable,
    tax,
    amount: addMoney(taxable, tax),
  };
}

export function calculateInvoiceSummary(
  lines: InvoiceLineDraft[],
  supplierState: string,
  customerState: string,
): InvoiceSummary {
  const calculations = lines.map(calculateInvoiceLine);
  const subtotal = addMoney(...calculations.map((line) => line.gross));
  const discount = addMoney(...calculations.map((line) => line.discount));
  const taxable = subtractMoney(subtotal, discount);
  const taxTotal = addMoney(...calculations.map((line) => line.tax));
  const intraState = supplierState === customerState;
  const splitTax = intraState
    ? splitMoneyInHalf(taxTotal)
    : { first: "0.00", second: "0.00" };
  const cgst = intraState ? splitTax.first : "0.00";
  const sgst = intraState ? splitTax.second : "0.00";
  const igst = intraState ? "0.00" : taxTotal;
  const beforeRoundOff = addMoney(taxable, cgst, sgst, igst);
  // [TBC: CA to confirm] The prototype rounds half-up to the nearest rupee.
  const total = roundMoneyToNearestRupee(beforeRoundOff);
  const roundOff = subtractMoney(total, beforeRoundOff);

  return {
    intraState,
    subtotal,
    discount,
    taxable,
    cgst,
    sgst,
    igst,
    roundOff,
    total,
    totalInWords: amountInIndianWords(total),
  };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function validateInvoiceDraft(draft: InvoiceDraft): InvoiceFieldErrors {
  const errors: InvoiceFieldErrors = {};
  if (!draft.customerId) errors.customerId = "Select a customer.";
  if (!validDate(draft.invoiceDate)) {
    errors.invoiceDate = "Enter a valid invoice date.";
  }
  if (!validDate(draft.dueDate)) {
    errors.dueDate = "Enter a valid due date.";
  } else if (
    validDate(draft.invoiceDate) &&
    draft.dueDate < draft.invoiceDate
  ) {
    errors.dueDate = "Due date cannot be before the invoice date.";
  }
  if (draft.lines.length === 0) {
    errors.lines = "Add at least one line item.";
  }

  draft.lines.forEach((line, index) => {
    const field = (name: string) => `lines.${index}.${name}`;
    if (!line.item.trim()) errors[field("item")] = "Enter an item description.";

    try {
      if (compareMoney(line.quantity, "0") <= 0) {
        errors[field("quantity")] = "Quantity must be greater than zero.";
      }
    } catch {
      errors[field("quantity")] = "Enter a valid quantity.";
    }

    try {
      if (compareMoney(line.rate, "0") < 0) {
        errors[field("rate")] = "Rate cannot be negative.";
      }
    } catch {
      errors[field("rate")] = "Enter a valid rate.";
    }

    try {
      if (
        compareMoney(line.discountPercent, "0") < 0 ||
        compareMoney(line.discountPercent, "100") > 0
      ) {
        errors[field("discountPercent")] =
          "Discount must be between 0% and 100%.";
      }
    } catch {
      errors[field("discountPercent")] = "Enter a valid discount percentage.";
    }

    if (!SAMPLE_TAX_RATES.some((rate) => rate === line.taxRate)) {
      errors[field("taxRate")] = "Select a sample tax rate.";
    }
  });

  return errors;
}
