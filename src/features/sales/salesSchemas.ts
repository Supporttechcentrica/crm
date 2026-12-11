import { z } from "zod";

const id = z.union([z.string(), z.number()]).transform(String);
const decimal = z.union([z.string(), z.number()]).transform(String);

export const salesDocumentTypeSchema = z.enum([
  "sales_quote",
  "sales_proforma",
  "sales_order",
  "delivery_challan",
  "sales_invoice",
  "sales_return",
  "sales_credit_note",
]);

export const salesDocumentCreationTypes = [
  "sales_invoice",
  "sales_quote",
  "sales_proforma",
] as const;

export type SalesDocumentCreationType =
  (typeof salesDocumentCreationTypes)[number];

export function isSalesDocumentCreationType(
  value: unknown,
): value is SalesDocumentCreationType {
  return salesDocumentCreationTypes.some((type) => type === value);
}

export const salesStatusSchema = z.enum(["draft", "issued", "cancelled"]);
export const invoicePaymentStatusSchema = z.enum([
  "paid",
  "partially_paid",
  "unpaid",
]);
export const invoiceDueStatusSchema = z.enum([
  "upcoming",
  "pending",
  "overdue",
]);

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function dateOnly(value: unknown): unknown {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)
    ? value.slice(0, 10)
    : value;
}

function normalizeSalesDocument(value: unknown): unknown {
  const document = objectValue(value);
  if (!document) return value;

  const lines = Array.isArray(document.lines)
    ? document.lines.map((value) => {
        const line = objectValue(value);
        if (!line) return value;
        return {
          ...line,
          variant_id: line.variant_id ?? line.product_variant_id,
          unit: line.unit ?? line.unit_code,
          taxable_value: line.taxable_value ?? line.taxable_amount,
          expiry_date: dateOnly(line.expiry_date),
        };
      })
    : document.lines;

  const totals = objectValue(document.totals);
  const normalizedTotals = totals
    ? totals
    : document.totals === null
      ? null
      : {
          subtotal: document.subtotal,
          discount_total: document.discount_total,
          taxable_value: document.taxable_value,
          cgst_amount: document.cgst_amount ?? document.cgst_total,
          sgst_amount: document.sgst_amount ?? document.sgst_total,
          igst_amount: document.igst_amount ?? document.igst_total,
          cess_amount: document.cess_amount ?? document.cess_total,
          tds_amount: document.tds_amount ?? document.tds_total,
          tcs_amount: document.tcs_amount ?? document.tcs_total,
          round_off: document.round_off,
          grand_total: document.grand_total,
          total: document.total ?? document.grand_total,
        };

  return {
    ...document,
    status: document.status === "paid" ? "issued" : document.status,
    document_date: dateOnly(document.document_date),
    due_date: dateOnly(document.due_date),
    lines,
    totals: normalizedTotals,
  };
}

export const salesLineSchema = z
  .object({
    id: id.optional(),
    item_name: z.string().nullable().optional(),
    product_id: id.optional(),
    variant_id: id.nullable().optional(),
    variant: z
      .object({
        id: id.optional(),
        product_id: id.optional(),
        name: z.string().optional(),
        sku: z.string().nullable().optional(),
        tracking_mode: z.enum(["none", "batch", "serial"]).optional(),
        unit: z.string().nullable().optional(),
      })
      .nullable()
      .optional(),
    description: z.string().nullable().optional(),
    quantity: decimal.optional(),
    unit_price: decimal.optional(),
    discount_percent: decimal.nullable().optional(),
    tax_inclusive: z.boolean().optional(),
    hsn_sac_code: z.string().nullable().optional(),
    unit: z.string().nullable().optional(),
    taxable_value: decimal.nullable().optional(),
    tax_rate: decimal.nullable().optional(),
    cgst_amount: decimal.nullable().optional(),
    sgst_amount: decimal.nullable().optional(),
    igst_amount: decimal.nullable().optional(),
    cess_amount: decimal.nullable().optional(),
    tax_rate_id: id.nullable().optional(),
    cess_rate_id: id.nullable().optional(),
    remaining_quantity: decimal.nullable().optional(),
    returnable_quantity: decimal.nullable().optional(),
    tax_amount: decimal.nullable().optional(),
    line_total: decimal.nullable().optional(),
    total: decimal.nullable().optional(),
    tracking_mode: z.enum(["none", "batch", "serial"]).optional(),
    batch_number: z.string().nullable().optional(),
    expiry_date: z.string().nullable().optional(),
    serial_numbers: z.array(z.string()).nullable().optional(),
  })
  .passthrough();

export const salesTotalsSchema = z
  .object({
    subtotal: decimal.nullable().optional(),
    discount_total: decimal.nullable().optional(),
    taxable_value: decimal.nullable().optional(),
    cgst_amount: decimal.nullable().optional(),
    sgst_amount: decimal.nullable().optional(),
    igst_amount: decimal.nullable().optional(),
    cess_amount: decimal.nullable().optional(),
    tax_total: decimal.nullable().optional(),
    tds_amount: decimal.nullable().optional(),
    tcs_amount: decimal.nullable().optional(),
    round_off: decimal.nullable().optional(),
    grand_total: decimal.nullable().optional(),
    total: decimal.nullable().optional(),
  })
  .passthrough();

export const salesTdsPreviewSchema = z
  .object({
    tds_rate_id: id,
    tds_base_amount: decimal,
    tds_total: decimal,
    grand_total: decimal,
  })
  .passthrough();

export const salesTcsPreviewSchema = z
  .object({
    tcs_apply_on: z.string(),
    tcs_base_amount: decimal,
    tcs_total: decimal,
    grand_total: decimal,
    balance: decimal,
  })
  .passthrough();

export const salesDocumentSchema = z.preprocess(
  normalizeSalesDocument,
  z
    .object({
      id,
      document_type: salesDocumentTypeSchema,
      status: salesStatusSchema,
      document_number: z.string().nullable().optional(),
      number: z.string().nullable().optional(),
      copy_type: z.enum(["original", "duplicate", "triplicate"]).optional(),
      copy_label: z.string().nullable().optional(),
      approval_status: z.string().nullable().optional(),
      document_date: z.string(),
      due_date: z.string().nullable().optional(),
      payment_status: invoicePaymentStatusSchema.nullable().optional(),
      due_status: invoiceDueStatusSchema.nullable().optional(),
      valid_until: z.string().nullable().optional(),
      financial_year_id: id.optional(),
      party_id: id,
      party: z
        .object({
          id: id.optional(),
          display_name: z.string().optional(),
          email: z.string().nullable().optional(),
          gstin: z.string().nullable().optional(),
          state_code: z.string().nullable().optional(),
        })
        .passthrough()
        .optional(),
      place_of_supply: z.string().nullable().optional(),
      supply_category: z.enum(["domestic", "export", "sez"]).optional(),
      warehouse_id: id.nullable().optional(),
      warehouse: z
        .object({
          id: id.optional(),
          name: z.string().optional(),
        })
        .passthrough()
        .nullable()
        .optional(),
      reference: z.string().nullable().optional(),
      notes: z.string().nullable().optional(),
      terms: z.string().nullable().optional(),
      source_document: z.record(z.string(), z.unknown()).nullable().optional(),
      source_document_id: id.nullable().optional(),
      derived_documents: z.array(z.record(z.string(), z.unknown())).optional(),
      converted_documents: z
        .array(z.record(z.string(), z.unknown()))
        .optional(),
      lines: z.array(salesLineSchema).optional().default([]),
      paid_amount: decimal.nullable().optional(),
      settled_amount: decimal.nullable().optional(),
      tds_rate_id: id.nullable().optional(),
      tds_rate: decimal.nullable().optional(),
      tds_total: decimal.nullable().optional(),
      tds_adjusted_amount: decimal.nullable().optional(),
      tcs_rate_id: id.nullable().optional(),
      tcs_apply_on: z.string().nullable().optional(),
      tcs_base_amount: decimal.nullable().optional(),
      tcs_total: decimal.nullable().optional(),
      balance: decimal.nullable().optional(),
      payment_mode: z.string().nullable().optional(),
      payment_mode_name: z.string().nullable().optional(),
      paid_on: z.string().nullable().optional(),
      totals: z.union([salesTotalsSchema, z.null()]).optional().default({}),
    })
    .passthrough(),
);

export const salesCursorSchema = z
  .object({
    data: z.array(salesDocumentSchema),
    next_cursor: z.string().nullable().optional(),
    prev_cursor: z.string().nullable().optional(),
    next: z.string().nullable().optional(),
    previous: z.string().nullable().optional(),
  })
  .passthrough();

export const openFinancialYearSchema = z
  .object({
    id,
    name: z.string().optional(),
    code: z.string().optional(),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    status: z.string().optional(),
    is_current: z.boolean().optional(),
  })
  .passthrough();

export const warehouseSchema = z
  .object({
    id,
    name: z.string(),
    code: z.string().nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .passthrough();

export const salesVariantSchema = z
  .object({
    id,
    product_id: id.optional(),
    name: z.string(),
    sku: z.string().nullable().optional(),
    unit: z.string().nullable().optional(),
    unit_name: z.string().nullable().optional(),
    product_type: z.enum(["product", "service"]).optional(),
    type: z.enum(["product", "service"]).optional(),
    tracking_mode: z.enum(["none", "batch", "serial"]).optional(),
    tax_rate_id: id.nullable().optional(),
    product_name: z.string().nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .passthrough();

export const shareSchema = z
  .object({
    id: id,
    channel: z.string().optional(),
    recipient: z.string().nullable().optional(),
    recipient_masked: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    status: z.enum(["queued", "sent", "failed", "read"]),
    created_at: z.string().optional(),
    updated_at: z.string().optional(),
  })
  .passthrough();

export const shareCursorSchema = z
  .object({
    data: z.array(shareSchema),
    next_cursor: z.string().nullable().optional(),
    prev_cursor: z.string().nullable().optional(),
    next: z.string().nullable().optional(),
    previous: z.string().nullable().optional(),
  })
  .passthrough();
