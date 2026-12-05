import {
  addMoney,
  compareMoney,
  multiplyMoney,
  percentageOfMoney,
  roundMoney,
  subtractMoney,
} from "../../shared/lib/money";

export type SalesLineEstimate = {
  quantity: string;
  unit_price: string;
  discount_percent: string;
};

export type SalesAmountEstimateLine = SalesLineEstimate & {
  tax_rate?: string;
  cess_rate?: string;
  tax_inclusive?: boolean;
};

export type SalesCopyType = "original" | "duplicate" | "triplicate";

export function copyLabelForType(value: unknown): string | undefined {
  switch (value) {
    case "original":
      return "ORIGINAL FOR RECIPIENT";
    case "duplicate":
      return "DUPLICATE FOR TRANSPORTER";
    case "triplicate":
      return "TRIPLICATE FOR SUPPLIER";
    default:
      return undefined;
  }
}

export function copyTypeForLabel(value: unknown): SalesCopyType | undefined {
  switch (value) {
    case "ORIGINAL FOR RECIPIENT":
    case "ORIGINAL":
      return "original";
    case "DUPLICATE FOR TRANSPORTER":
    case "DUPLICATE":
      return "duplicate";
    case "TRIPLICATE FOR SUPPLIER":
    case "TRIPLICATE":
      return "triplicate";
    default:
      return undefined;
  }
}

export function createCursorStack(initialCursor: string | null = null) {
  let cursor = initialCursor;
  const previous: string[] = [];
  return {
    getCursor: () => cursor,
    pushNext(nextCursor: string) {
      if (cursor) previous.push(cursor);
      cursor = nextCursor;
    },
    previousCursor() {
      if (previous.length === 0) return null;
      cursor = previous.pop() ?? null;
      return cursor;
    },
  };
}

export function estimateLines(lines: SalesLineEstimate[]) {
  let subtotal = "0.00";
  let discount = "0.00";
  let taxable = "0.00";
  for (const line of lines) {
    const lineSubtotal = multiplyMoney(
      line.unit_price || "0",
      line.quantity || "0",
    );
    const lineDiscount = percentageOfMoney(
      lineSubtotal,
      line.discount_percent || "0",
    );
    const lineTaxable = roundMoney(addMoney(lineSubtotal, `-${lineDiscount}`));
    subtotal = addMoney(subtotal, lineSubtotal);
    discount = addMoney(discount, lineDiscount);
    taxable = addMoney(taxable, lineTaxable);
  }
  return {
    subtotal: roundMoney(subtotal),
    discount_total: roundMoney(discount),
    taxable_value: roundMoney(taxable),
  };
}

export function estimateSalesAmounts(lines: SalesAmountEstimateLine[]): {
  subtotal: string;
  discount_total: string;
  taxable_value: string;
  tax_total: string;
  grand_total: string;
} | null {
  let subtotal = "0.00";
  let discountTotal = "0.00";
  let taxableValue = "0.00";
  let taxTotal = "0.00";
  let grandTotal = "0.00";

  for (const line of lines) {
    const quantity = line.quantity || "0";
    const unitPrice = line.unit_price || "0";
    const discountPercent = line.discount_percent || "0";
    const taxRate = line.tax_rate || "0";
    const cessRate = line.cess_rate || "0";
    const values = [quantity, unitPrice, discountPercent, taxRate, cessRate];
    if (values.some((value) => !/^\d+(?:\.\d+)?$/.test(value))) return null;
    if (
      compareMoney(discountPercent, "100") > 0 ||
      compareMoney(taxRate, "100") > 0 ||
      compareMoney(cessRate, "100") > 0
    )
      return null;

    const lineSubtotal = multiplyMoney(quantity, unitPrice);
    const lineDiscount = percentageOfMoney(lineSubtotal, discountPercent);
    const afterDiscount = subtractMoney(lineSubtotal, lineDiscount);
    const combinedRate = addMoney(taxRate, cessRate);
    const includedTaxPercent =
      line.tax_inclusive && compareMoney(combinedRate, "0") > 0
        ? ((Number(combinedRate) / (100 + Number(combinedRate))) * 100).toFixed(
            12,
          )
        : combinedRate;
    const lineTax = percentageOfMoney(afterDiscount, includedTaxPercent);
    const lineTaxable = line.tax_inclusive
      ? subtractMoney(afterDiscount, lineTax)
      : afterDiscount;
    const lineTotal = line.tax_inclusive
      ? afterDiscount
      : addMoney(lineTaxable, lineTax);

    subtotal = addMoney(subtotal, lineSubtotal);
    discountTotal = addMoney(discountTotal, lineDiscount);
    taxableValue = addMoney(taxableValue, lineTaxable);
    taxTotal = addMoney(taxTotal, lineTax);
    grandTotal = addMoney(grandTotal, lineTotal);
  }

  return {
    subtotal: roundMoney(subtotal),
    discount_total: roundMoney(discountTotal),
    taxable_value: roundMoney(taxableValue),
    tax_total: roundMoney(taxTotal),
    grand_total: roundMoney(grandTotal),
  };
}

export function validateIdempotencyKey(key: string): boolean {
  return /^[A-Za-z0-9._:-]{8,100}$/.test(key);
}

export function documentTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    sales_quote: "QUOTATION",
    sales_proforma: "PROFORMA INVOICE",
    sales_order: "Sales order",
    delivery_challan: "Delivery challan",
    sales_invoice: "TAX INVOICE",
    sales_return: "Sales return",
    sales_credit_note: "Sales credit note",
  };
  return labels[type] ?? type;
}

export function allowedConversionTargets(type: string): string[] {
  if (type === "sales_quote") return ["sales_order"];
  if (type === "sales_order") return ["sales_invoice"];
  if (type === "delivery_challan") return ["sales_invoice"];
  if (type === "sales_invoice") return ["sales_return", "sales_credit_note"];
  return [];
}
