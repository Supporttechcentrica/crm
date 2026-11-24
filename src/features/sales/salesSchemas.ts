import { z } from "zod";

const id = z.union([z.string(), z.number()]).transform(String);
const decimal = z.union([z.string(), z.number()]).transform(String);

export const salesDocumentTypeSchema = z.enum([
  "sales_quote",
  "sales_order",
  "delivery_challan",
  "sales_invoice",
  "sales_return",
  "sales_credit_note",
]);

export const salesStatusSchema = z.enum(["draft", "issued", "cancelled"]);

export const salesLineSchema = z
  .object({
    id: id.optional(),
    product_id: id.optional(),
    variant_id: id.optional(),
    variant: z
      .object({
        id: id.optional(),
        product_id: id.optional(),
        name: z.string().optional(),
        sku: z.string().nullable().optional(),
        tracking_mode: z.enum(["none", "batch", "serial"]).optional(),
        unit: z.string().nullable().optional(),
      })
      .optional(),
    description: z.string().nullable().optional(),
    quantity: decimal.optional(),
    unit_price: decimal.optional(),
    discount_percent: decimal.optional(),
    hsn_sac_code: z.string().nullable().optional(),
    unit: z.string().nullable().optional(),
    taxable_value: decimal.optional(),
    cgst_amount: decimal.optional(),
    sgst_amount: decimal.optional(),
    igst_amount: decimal.optional(),
    cess_amount: decimal.optional(),
    tax_rate_id: id.nullable().optional(),
    cess_rate_id: id.nullable().optional(),
    remaining_quantity: decimal.nullable().optional(),
    returnable_quantity: decimal.nullable().optional(),
    tax_amount: decimal.optional(),
    line_total: decimal.optional(),
    total: decimal.optional(),
    tracking_mode: z.enum(["none", "batch", "serial"]).optional(),
  })
  .passthrough();

export const salesTotalsSchema = z
  .object({
    subtotal: decimal.optional(),
    discount_total: decimal.optional(),
    taxable_value: decimal.optional(),
    cgst_amount: decimal.optional(),
    sgst_amount: decimal.optional(),
    igst_amount: decimal.optional(),
    cess_amount: decimal.optional(),
    tax_total: decimal.optional(),
    tds_amount: decimal.optional(),
    tcs_amount: decimal.optional(),
    round_off: decimal.optional(),
    grand_total: decimal.optional(),
    total: decimal.optional(),
  })
  .passthrough();

export const salesDocumentSchema = z
  .object({
    id,
    document_type: salesDocumentTypeSchema,
    status: salesStatusSchema,
    document_number: z.string().nullable().optional(),
    number: z.string().nullable().optional(),
    document_date: z.string(),
    due_date: z.string().nullable().optional(),
    financial_year_id: id.optional(),
    party_id: id,
    party: z
      .object({
        id: id.optional(),
        display_name: z.string().optional(),
        email: z.string().nullable().optional(),
        state_code: z.string().nullable().optional(),
      })
      .passthrough()
      .optional(),
    place_of_supply: z.string().nullable().optional(),
    supply_category: z.enum(["domestic", "export", "sez"]).optional(),
    warehouse_id: id.nullable().optional(),
    reference: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    source_document: z.record(z.string(), z.unknown()).optional(),
    source_document_id: id.nullable().optional(),
    derived_documents: z.array(z.record(z.string(), z.unknown())).optional(),
    converted_documents: z.array(z.record(z.string(), z.unknown())).optional(),
    lines: z.array(salesLineSchema).optional().default([]),
    totals: z.union([salesTotalsSchema, z.null()]).optional().default({}),
  })
  .passthrough();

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
