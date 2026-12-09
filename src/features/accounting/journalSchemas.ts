import { z } from "zod";

const id = z.union([z.string(), z.number()]).transform(String);
const decimal = z
  .union([z.string(), z.number()])
  .transform(String)
  .refine((value) => /^\d+(?:\.\d{1,2})?$/.test(value));

export const journalAccountSchema = z
  .object({
    id,
    code: z.string(),
    name: z.string(),
    type: z.enum(["asset", "liability", "equity", "income", "expense"]),
    is_active: z.boolean().optional(),
    is_group: z.boolean().optional(),
    parent_id: id.nullable().optional(),
  })
  .passthrough();

export const journalFinancialYearSchema = z
  .object({
    id: id.optional(),
    name: z.string(),
    start_date: z.string(),
    end_date: z.string(),
    status: z.string().optional(),
    is_current: z.boolean().optional(),
  })
  .passthrough();

export const journalLineSchema = z
  .object({
    id: id.optional(),
    line_number: z.number().optional(),
    account_id: id,
    display_account_name: z.string().nullable().optional(),
    party_id: id.nullable().optional(),
    description: z.string().nullable().optional(),
    debit: decimal,
    credit: decimal,
    account: journalAccountSchema.nullable().optional(),
    party: z
      .object({
        id: id.optional(),
        display_name: z.string().optional(),
        type: z.enum(["customer", "vendor", "both"]).optional(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

const personSchema = z
  .object({
    id: id.optional(),
    name: z.string().nullable().optional(),
  })
  .passthrough();

export const journalDocumentSchema = z
  .object({
    id: id.optional(),
    title: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    file_name: z.string().nullable().optional(),
    filename: z.string().nullable().optional(),
    mime_type: z.string().nullable().optional(),
    size: z.number().optional(),
    created_at: z.string().nullable().optional(),
  })
  .passthrough();

export const journalSchema = z
  .object({
    id,
    financial_year_id: id,
    document_type: z.literal("journal").optional(),
    source_type: z.string().nullable().optional(),
    source_id: id.nullable().optional(),
    document_number: z.string().nullable().optional(),
    entry_date: z.string(),
    name: z.string().nullable().optional(),
    payment_method: z.string().nullable().optional(),
    reference: z.string().nullable().optional(),
    narration: z.string(),
    status: z.enum(["draft", "posted"]),
    total_debit: decimal,
    total_credit: decimal,
    created_by: id.nullable().optional(),
    posted_by: id.nullable().optional(),
    created_at: z.string().nullable().optional(),
    posted_at: z.string().nullable().optional(),
    financial_year: journalFinancialYearSchema.nullable().optional(),
    creator: personSchema.nullable().optional(),
    poster: personSchema.nullable().optional(),
    documents: z.array(journalDocumentSchema).optional(),
    lines: z.array(journalLineSchema).optional(),
  })
  .passthrough();

export const journalDetailSchema = journalSchema.extend({
  lines: z.array(journalLineSchema),
});

export const journalApprovalSchema = z
  .object({
    id: id.optional(),
    action: z.string(),
    subject_type: z.string(),
    subject_id: id,
    status: z.string(),
  })
  .passthrough();

export type JournalAccount = z.infer<typeof journalAccountSchema>;
export type JournalFinancialYear = z.infer<typeof journalFinancialYearSchema>;
export type JournalLine = z.infer<typeof journalLineSchema>;
export type JournalEntry = z.infer<typeof journalSchema>;
export type JournalDetail = z.infer<typeof journalDetailSchema>;
export type JournalApproval = z.infer<typeof journalApprovalSchema>;
export type JournalDocument = z.infer<typeof journalDocumentSchema>;
