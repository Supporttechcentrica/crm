import type { ZodType } from "zod";

export type Account = {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "expense";
  parent_id?: string | null;
  is_group: boolean;
  is_active: boolean;
};

export type JournalLine = {
  account_id: string;
  debit: string;
  credit: string;
};

export type Journal = {
  id: string;
  number?: string | null;
  entry_date: string;
  reference?: string | null;
  narration?: string | null;
  status: "draft" | "posted";
  lines: JournalLine[];
};

export const accountSchema: ZodType<Account>;
export const journalLineSchema: ZodType<JournalLine>;
export const journalSchema: ZodType<Journal>;
export const trialBalanceSchema: ZodType<{
  financial_year: unknown;
  as_of_date: string;
  total_debit: string;
  total_credit: string;
  is_balanced: boolean;
  data: Array<{
    account_id: string;
    account_code?: string;
    account_name?: string;
    debit: string;
    credit: string;
  }>;
}>;
