import {
  addMoney,
  multiplyMoney,
  percentageOfMoney,
  roundMoney,
} from "../../shared/lib/money";

export type SalesLineEstimate = {
  variant_id: string;
  quantity: string;
  unit_price: string;
  discount_percent: string;
};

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
  if (type === "sales_order") return ["delivery_challan", "sales_invoice"];
  if (type === "delivery_challan") return ["sales_invoice"];
  if (type === "sales_invoice") return ["sales_return", "sales_credit_note"];
  return [];
}
