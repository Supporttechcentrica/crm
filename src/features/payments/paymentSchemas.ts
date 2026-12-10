import { z } from "zod";

const id = z.union([z.string(), z.number()]).transform(String);
const decimal = z.union([z.string(), z.number()]).transform(String);

export const paymentPartySchema = z
  .object({
    id: id.optional(),
    display_name: z.string().optional(),
    gstin: z.string().nullable().optional(),
    state_code: z.string().nullable().optional(),
  })
  .passthrough();

const allocatedDocumentSchema = z
  .object({
    id: id.optional(),
    document_id: id.optional(),
    invoice_id: id.optional(),
    document_number: z.string().nullable().optional(),
    invoice_number: z.string().nullable().optional(),
    number: z.string().nullable().optional(),
    total: decimal.optional(),
    grand_total: decimal.optional(),
    paid_amount: decimal.optional(),
    balance: decimal.optional(),
    status: z.string().optional(),
  })
  .passthrough();

export const paymentAllocationSchema = z
  .object({
    id: id.optional(),
    document_id: id.optional(),
    invoice_id: id.optional(),
    document_number: z.string().nullable().optional(),
    invoice_number: z.string().nullable().optional(),
    number: z.string().nullable().optional(),
    amount: decimal.optional(),
    total: decimal.optional(),
    grand_total: decimal.optional(),
    paid_amount: decimal.optional(),
    balance: decimal.optional(),
    document: allocatedDocumentSchema.nullable().optional(),
    invoice: allocatedDocumentSchema.nullable().optional(),
    sales_document: allocatedDocumentSchema.nullable().optional(),
  })
  .passthrough();

export const journalSchema = z
  .object({
    id: id.optional(),
    number: z.string().nullable().optional(),
    entry_date: z.string().optional(),
    status: z.string().optional(),
  })
  .passthrough();

export const paymentSchema = z
  .object({
    id,
    financial_year_id: id.optional(),
    number: z.string().optional(),
    payment_number: z.string().optional(),
    direction: z.string().optional(),
    payment_date: z.string().optional(),
    date: z.string().optional(),
    party_id: id.optional(),
    party: paymentPartySchema.optional(),
    account_id: id.optional(),
    account: z
      .object({
        id: id.optional(),
        name: z.string().optional(),
        code: z.string().optional(),
      })
      .passthrough()
      .optional(),
    payment_method: z.string().optional(),
    method: z.string().optional(),
    reference: z.string().nullable().optional(),
    amount: decimal.optional(),
    allocated_amount: decimal.optional(),
    unallocated_amount: decimal.optional(),
    status: z.string().optional(),
    journal: journalSchema.nullable().optional(),
    allocations: z.array(paymentAllocationSchema).optional().default([]),
  })
  .passthrough();

export const paymentCursorSchema = z
  .object({
    data: z.array(paymentSchema),
    next_cursor: z.string().nullable().optional(),
    prev_cursor: z.string().nullable().optional(),
  })
  .passthrough();

export const outstandingRowSchema = z
  .object({
    id: id.optional(),
    document_id: id.optional(),
    invoice_id: id.optional(),
    document_number: z.string().nullable().optional(),
    number: z.string().nullable().optional(),
    document_date: z.string().optional(),
    invoice_date: z.string().optional(),
    due_date: z.string().nullable().optional(),
    party_id: id.optional(),
    party: paymentPartySchema.optional(),
    total: decimal.optional(),
    grand_total: decimal.optional(),
    paid_amount: decimal.optional(),
    balance: decimal.optional(),
    status: z.string().optional(),
    due_status: z
      .enum(["upcoming", "pending", "overdue"])
      .nullable()
      .optional(),
    days_overdue: z.number().optional(),
    aging_bucket: z
      .enum(["current", "1_30", "31_60", "61_90", "over_90"])
      .optional(),
  })
  .passthrough();

export const outstandingCursorSchema = z
  .object({
    data: z.array(outstandingRowSchema),
    next_cursor: z.string().nullable().optional(),
    prev_cursor: z.string().nullable().optional(),
  })
  .passthrough();

export const depositAccountSchema = z
  .object({
    id: z.union([z.string(), z.number()]),
    name: z.string(),
    code: z.string().optional(),
    type: z.string().optional(),
    is_active: z.boolean().optional(),
    is_group: z.boolean().optional(),
    is_payment_account: z.boolean().optional(),
  })
  .passthrough();
