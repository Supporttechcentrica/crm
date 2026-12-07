import { addMoney, compareMoney, subtractMoney } from "../../shared/lib/money";
import type {
  JournalAccount,
  JournalDetail,
  JournalFinancialYear,
} from "./journalSchemas";

export type JournalLineDraft = {
  rowId: string;
  account_id: string;
  party_id?: string;
  description: string;
  debit: string;
  credit: string;
};

export type JournalDraft = {
  financial_year_id: string;
  entry_date: string;
  payment_method: string;
  name: string;
  reference: string;
  narration: string;
  lines: JournalLineDraft[];
};

export type JournalCreateInput = {
  financial_year_id: string;
  entry_date: string;
  name: string;
  payment_method?: string;
  reference?: string;
  narration: string;
  lines: Array<{
    account_id: string;
    party_id?: string;
    description?: string;
    debit: string;
    credit: string;
  }>;
  file?: File;
  document?: string;
  document_title?: string;
};

export type JournalUpdateInput = Omit<
  JournalCreateInput,
  "financial_year_id" | "payment_method"
> & {
  payment_method: string | null;
};

export type JournalTotals = {
  debit: string;
  credit: string;
  difference: string;
  balanced: boolean;
};

const moneyPattern = /^\d+(?:\.\d{0,2})?$/;
let nextRowId = 0;

export function newJournalLine(
  values: Partial<Omit<JournalLineDraft, "rowId">> = {},
): JournalLineDraft {
  nextRowId += 1;
  return {
    rowId: `journal-line-${nextRowId}`,
    account_id: values.account_id ?? "",
    party_id: values.party_id ?? "",
    description: values.description ?? "",
    debit: values.debit ?? "0.00",
    credit: values.credit ?? "0.00",
  };
}

export function createEmptyJournalDraft(
  today: string,
  financialYearId = "",
): JournalDraft {
  return {
    financial_year_id: financialYearId,
    entry_date: today,
    payment_method: "",
    name: "",
    reference: "",
    narration: "",
    lines: [newJournalLine(), newJournalLine()],
  };
}

export function journalToDraft(entry: JournalDetail): JournalDraft {
  return {
    financial_year_id: entry.financial_year_id,
    entry_date: datePart(entry.entry_date),
    payment_method: entry.payment_method ?? "",
    name: entry.name ?? "",
    reference: entry.reference ?? "",
    narration: entry.narration,
    lines: entry.lines.map((line) =>
      newJournalLine({
        account_id: line.account_id,
        party_id: line.party_id ?? "",
        description: line.description ?? "",
        debit: line.debit,
        credit: line.credit,
      }),
    ),
  };
}

export function parseMoneyToMinorUnits(value: string): bigint | null {
  const trimmed = value.trim();
  if (!moneyPattern.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function normalizeJournalMoney(value: string): string | null {
  const minor = parseMoneyToMinorUnits(value);
  if (minor === null) return null;
  return `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
}

export function calculateJournalTotals(
  lines: JournalLineDraft[],
): JournalTotals {
  const debitValues = lines.map((line) => normalizeJournalMoney(line.debit));
  const creditValues = lines.map((line) => normalizeJournalMoney(line.credit));
  const debit = addMoney(...debitValues.map((value) => value ?? "0.00"));
  const credit = addMoney(...creditValues.map((value) => value ?? "0.00"));
  const order = compareMoney(debit, credit);
  return {
    debit,
    credit,
    difference:
      order >= 0 ? subtractMoney(debit, credit) : subtractMoney(credit, debit),
    balanced: order === 0,
  };
}

export function journalDateInYear(
  entryDate: string,
  financialYear?: JournalFinancialYear,
): boolean | null {
  if (!entryDate || !financialYear) return null;
  const date = datePart(entryDate);
  const start = datePart(financialYear.start_date);
  const end = datePart(financialYear.end_date);
  if (!isDatePart(date) || !isDatePart(start) || !isDatePart(end)) return null;
  return date >= start && date <= end;
}

export function datePart(value: string): string {
  return value.slice(0, 10);
}

export function formatJournalDate(value: string): string {
  const date = datePart(value);
  if (!isDatePart(date)) return "—";
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function validateJournalDraft(
  draft: JournalDraft,
  accounts: JournalAccount[],
  financialYears: JournalFinancialYear[],
  requireBalance = false,
  activePaymentMethods?: readonly string[],
  companyAccountId?: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const selectedYear = financialYears.find(
    (year) => year.id === draft.financial_year_id,
  );

  if (!draft.financial_year_id || !selectedYear) {
    errors.financial_year_id = "Select an open financial year.";
  }
  if (!isDatePart(draft.entry_date)) {
    errors.entry_date = "Enter a valid entry date.";
  }
  if (!draft.name.trim()) {
    errors.name = "Enter a voucher name.";
  } else if (draft.name.trim().length > 100) {
    errors.name = "Voucher name must be 100 characters or fewer.";
  }
  if (!draft.narration.trim()) {
    errors.narration = "Enter a narration.";
  }
  if (
    draft.payment_method.trim() &&
    activePaymentMethods &&
    !activePaymentMethods.includes(draft.payment_method)
  ) {
    errors.payment_method =
      "Select an active payment method for this company, or clear the field.";
  }
  if (draft.lines.length < 2) {
    errors.lines = "A journal voucher needs at least two lines.";
  } else if (draft.lines.length > 100) {
    errors.lines = "A journal voucher can contain at most 100 lines.";
  }

  const selectableAccounts = new Set(
    accounts
      .filter(
        (account) => account.is_active === true && account.is_group === false,
      )
      .map((account) => account.id),
  );

  draft.lines.forEach((line, index) => {
    const prefix = `lines.${index}`;
    const isCompanyLine =
      index === 0 &&
      (companyAccountId === undefined || line.account_id === companyAccountId);
    if (!isCompanyLine && !line.party_id?.trim()) {
      errors[`${prefix}.account_id`] = "Select a customer or vendor.";
    } else if (!line.account_id || !selectableAccounts.has(line.account_id)) {
      errors[`${prefix}.account_id`] = isCompanyLine
        ? "Company journal setup is unavailable."
        : "Choose another customer or vendor.";
    }

    const debit = parseMoneyToMinorUnits(line.debit);
    const credit = parseMoneyToMinorUnits(line.credit);
    if (debit === null || credit === null) {
      if (debit === null) {
        errors[`${prefix}.debit`] =
          "Enter a non-negative amount with at most two decimal places.";
      }
      if (credit === null) {
        errors[`${prefix}.credit`] =
          "Enter a non-negative amount with at most two decimal places.";
      }
      return;
    }

    const hasDebit = debit > 0n;
    const hasCredit = credit > 0n;
    if (hasDebit === hasCredit) {
      errors[prefix] = "Enter a positive debit or credit, but not both.";
    }
  });

  if (requireBalance && Object.keys(errors).length === 0) {
    const totals = calculateJournalTotals(draft.lines);
    if (!totals.balanced) {
      errors.lines = "Total debits and credits must be equal before posting.";
    }
  }
  return errors;
}

export function toJournalCreateInput(draft: JournalDraft): JournalCreateInput {
  return {
    financial_year_id: draft.financial_year_id,
    entry_date: datePart(draft.entry_date),
    name: draft.name.trim(),
    ...(draft.payment_method.trim()
      ? { payment_method: draft.payment_method.trim() }
      : {}),
    reference: draft.reference.trim() || undefined,
    narration: draft.narration.trim(),
    lines: draft.lines.map((line) => {
      const debit = normalizeJournalMoney(line.debit);
      const credit = normalizeJournalMoney(line.credit);
      if (debit === null || credit === null) {
        throw new TypeError("Journal amounts must have at most two decimals.");
      }
      return {
        account_id: line.account_id,
        ...(line.party_id?.trim() ? { party_id: line.party_id } : {}),
        description: line.description.trim() || undefined,
        debit,
        credit,
      };
    }),
  };
}

export function toJournalUpdateInput(draft: JournalDraft): JournalUpdateInput {
  const input = toJournalCreateInput(draft);
  return {
    entry_date: input.entry_date,
    name: input.name,
    payment_method: input.payment_method ?? null,
    reference: input.reference,
    narration: input.narration,
    lines: input.lines,
  };
}

function isDatePart(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}
