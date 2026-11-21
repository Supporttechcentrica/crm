import { z } from "zod";

export const accountSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  code: z.string(),
  name: z.string(),
  type: z.enum(["asset", "liability", "equity", "income", "expense"]),
  parent_id: z.union([z.string(), z.number(), z.null()]).optional(),
  is_group: z.boolean(),
  is_active: z.boolean(),
});

export const journalLineSchema = z.object({
  account_id: z.union([z.string(), z.number()]).transform(String),
  debit: z.string(),
  credit: z.string(),
});

export const journalSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  number: z.string().nullable().optional(),
  entry_date: z.string(),
  reference: z.string().nullable().optional(),
  narration: z.string().nullable().optional(),
  status: z.enum(["draft", "posted"]),
  lines: z.array(journalLineSchema).min(2).max(100),
});

export const trialBalanceSchema = z.object({
  financial_year: z.unknown(),
  as_of_date: z.string(),
  total_debit: z.string(),
  total_credit: z.string(),
  is_balanced: z.boolean(),
  data: z.array(
    z.object({
      account_id: z.union([z.string(), z.number()]).transform(String),
      account_code: z.string().optional(),
      account_name: z.string().optional(),
      debit: z.string(),
      credit: z.string(),
    }),
  ),
});
