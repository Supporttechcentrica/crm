import { describe, expect, it } from "vitest";
import {
  calculateJournalTotals,
  createEmptyJournalDraft,
  datePart,
  formatJournalDate,
  journalDateInYear,
  journalToDraft,
  newJournalLine,
  normalizeJournalMoney,
  parseMoneyToMinorUnits,
  toJournalCreateInput,
  toJournalUpdateInput,
  validateJournalDraft,
  type JournalDraft,
} from "../features/accounting/journalLogic";
import type {
  JournalAccount,
  JournalDetail,
  JournalFinancialYear,
} from "../features/accounting/journalSchemas";

const year: JournalFinancialYear = {
  id: "fy-1",
  name: "2026-27",
  start_date: "2026-04-01T00:00:00.000Z",
  end_date: "2027-03-31T00:00:00.000Z",
  status: "open",
};

const accounts: JournalAccount[] = [
  {
    id: "cash",
    code: "1001",
    name: "Cash",
    type: "asset",
    is_active: true,
    is_group: false,
  },
  {
    id: "income",
    code: "4001",
    name: "Income",
    type: "income",
    is_active: true,
    is_group: false,
  },
  {
    id: "group",
    code: "4000",
    name: "Income group",
    type: "income",
    is_active: true,
    is_group: true,
  },
  {
    id: "inactive",
    code: "9999",
    name: "Inactive",
    type: "asset",
    is_active: false,
    is_group: false,
  },
];

function balancedDraft(): JournalDraft {
  return {
    financial_year_id: "fy-1",
    entry_date: "2026-04-02",
    payment_method: "",
    name: " Opening journal ",
    reference: " ref-1 ",
    narration: "  Opening entry ",
    lines: [
      {
        rowId: "row-1",
        account_id: "cash",
        description: " Cash received ",
        debit: "0.10",
        credit: "0.00",
      },
      {
        rowId: "row-2",
        account_id: "income",
        party_id: "vendor-1",
        description: "",
        debit: "0.00",
        credit: "0.10",
      },
    ],
  };
}

describe("journal voucher money, date, and draft logic", () => {
  it("creates blank rows and normalizes loaded voucher dates without changing the day", () => {
    const empty = createEmptyJournalDraft("2026-04-02", "fy-1");
    expect(empty.financial_year_id).toBe("fy-1");
    expect(empty.name).toBe("");
    expect(empty.lines).toHaveLength(2);
    expect(empty.lines[0]?.rowId).not.toBe(empty.lines[1]?.rowId);
    expect(newJournalLine()).toMatchObject({
      account_id: "",
      description: "",
      debit: "0.00",
      credit: "0.00",
    });

    const entry: JournalDetail = {
      id: "journal-1",
      financial_year_id: "fy-1",
      entry_date: "2026-04-01T00:00:00.000Z",
      name: "Opening journal",
      narration: "Opening",
      status: "draft",
      total_debit: "1.00",
      total_credit: "1.00",
      lines: [
        {
          account_id: "cash",
          debit: "1.00",
          credit: "0.00",
        },
        {
          account_id: "income",
          debit: "0.00",
          credit: "1.00",
        },
      ],
    };
    expect(journalToDraft(entry)).toMatchObject({
      entry_date: "2026-04-01",
      name: "Opening journal",
    });
    expect(datePart("2026-04-01T00:00:00.000Z")).toBe("2026-04-01");
    expect(formatJournalDate("2026-04-01T00:00:00.000Z")).toBe("01 Apr 2026");
    expect(formatJournalDate("not-a-date")).toBe("—");
    expect(formatJournalDate("2026-02-31")).toBe("—");
    expect(formatJournalDate("0001-01-01")).toBe("—");
  });

  it.each([
    ["whole rupees", "10", 1000n, "10.00"],
    ["paise", "0.1", 10n, "0.10"],
    ["two paise digits", "0.20", 20n, "0.20"],
    ["blank", "", null, null],
    ["negative", "-1.00", null, null],
    ["too many decimals", "1.001", null, null],
    ["exponent", "1e2", null, null],
  ])("parses %s as a decimal string", (_label, input, minor, normalized) => {
    expect(parseMoneyToMinorUnits(input as string)).toBe(minor);
    expect(normalizeJournalMoney(input as string)).toBe(normalized);
  });

  it("sums decimal strings using minor units, including 0.1 plus 0.2", () => {
    const totals = calculateJournalTotals([
      { ...newJournalLine(), debit: "0.1" },
      { ...newJournalLine(), debit: "0.2" },
      { ...newJournalLine(), credit: "0.3" },
    ]);
    expect(totals).toEqual({
      debit: "0.30",
      credit: "0.30",
      difference: "0.00",
      balanced: true,
    });
    expect(
      calculateJournalTotals([
        { ...newJournalLine(), debit: "2.00" },
        { ...newJournalLine(), credit: "1.25" },
      ]),
    ).toMatchObject({ difference: "0.75", balanced: false });
    expect(
      calculateJournalTotals([
        { ...newJournalLine(), debit: "bad" },
        { ...newJournalLine(), credit: "0.25" },
      ]),
    ).toMatchObject({ debit: "0.00", credit: "0.25", balanced: false });
  });

  it("reports selected-year date status without converting the date", () => {
    expect(journalDateInYear("2026-04-01", year)).toBe(true);
    expect(journalDateInYear("2027-04-01", year)).toBe(false);
    expect(journalDateInYear("invalid", year)).toBeNull();
    expect(journalDateInYear("2026-04-01", undefined)).toBeNull();
  });

  it("allows an unbalanced valid draft, but requires exact balance to post", () => {
    const draft = balancedDraft();
    expect(validateJournalDraft(draft, accounts, [year])).toEqual({});

    const unbalanced = {
      ...draft,
      lines: draft.lines.map((line, index) =>
        index === 1 ? { ...line, credit: "0.09" } : line,
      ),
    };
    expect(validateJournalDraft(unbalanced, accounts, [year])).toEqual({});
    expect(validateJournalDraft(unbalanced, accounts, [year], true)).toEqual({
      lines: "Total debits and credits must be equal before posting.",
    });
  });

  it("requires a party for every non-company line and rejects invalid setup", () => {
    const draft = balancedDraft();
    const missingHeader = {
      ...draft,
      financial_year_id: "",
      entry_date: "2026-02-31",
      name: " ",
      narration: " ",
      lines: [
        { ...draft.lines[0]!, account_id: "group" },
        { ...draft.lines[1]!, account_id: "inactive" },
      ],
    };
    expect(validateJournalDraft(missingHeader, accounts, [year])).toMatchObject(
      {
        financial_year_id: "Select an open financial year.",
        entry_date: "Enter a valid entry date.",
        name: "Enter a voucher name.",
        narration: "Enter a narration.",
        "lines.0.account_id": "Company journal setup is unavailable.",
        "lines.1.account_id": "Choose another customer or vendor.",
      },
    );
    expect(
      validateJournalDraft(
        {
          ...draft,
          lines: [draft.lines[0]!, { ...draft.lines[1]!, party_id: "" }],
        },
        accounts,
        [year],
        false,
        undefined,
        "cash",
      )["lines.1.account_id"],
    ).toBe("Select a customer or vendor.");
    expect(
      validateJournalDraft({ ...draft, lines: [draft.lines[0]!] }, accounts, [
        year,
      ]).lines,
    ).toBe("A journal voucher needs at least two lines.");
    expect(
      validateJournalDraft({ ...draft, name: "x".repeat(101) }, accounts, [
        year,
      ]).name,
    ).toBe("Voucher name must be 100 characters or fewer.");
    expect(
      validateJournalDraft(
        {
          ...draft,
          lines: Array.from({ length: 101 }, (_, index) => ({
            ...draft.lines[index % 2]!,
            rowId: `row-${index}`,
          })),
        },
        accounts,
        [year],
      ).lines,
    ).toBe("A journal voucher can contain at most 100 lines.");
  });

  it("rejects lines with invalid precision, zero-sided amounts, or both sides positive", () => {
    const draft = balancedDraft();
    const invalid = {
      ...draft,
      lines: [
        { ...draft.lines[0]!, debit: "1.001", credit: "0.00" },
        { ...draft.lines[1]!, debit: "1.00", credit: "1.00" },
      ],
    };
    expect(validateJournalDraft(invalid, accounts, [year])).toMatchObject({
      "lines.0.debit":
        "Enter a non-negative amount with at most two decimal places.",
      "lines.1": "Enter a positive debit or credit, but not both.",
    });
    const zeroLine = {
      ...draft,
      lines: [
        { ...draft.lines[0]!, debit: "0.00", credit: "0.00" },
        draft.lines[1]!,
      ],
    };
    expect(validateJournalDraft(zeroLine, accounts, [year])["lines.0"]).toBe(
      "Enter a positive debit or credit, but not both.",
    );
    expect(
      validateJournalDraft(
        {
          ...draft,
          lines: [{ ...draft.lines[0]!, credit: "1.001" }, draft.lines[1]!],
        },
        accounts,
        [year],
      ),
    ).toHaveProperty("lines.0.credit");
  });

  it("rejects unnormalizable amounts when building a request", () => {
    expect(() =>
      toJournalCreateInput({
        ...balancedDraft(),
        lines: [
          { ...balancedDraft().lines[0]!, debit: "1.001" },
          ...balancedDraft().lines.slice(1),
        ],
      }),
    ).toThrow("Journal amounts must have at most two decimals.");
  });

  it("serializes an active payment method and rejects values outside the company list", () => {
    const draft = { ...balancedDraft(), payment_method: "bank_transfer" };
    expect(
      validateJournalDraft(draft, accounts, [year], false, [
        "cash",
        "bank_transfer",
      ]),
    ).not.toHaveProperty("payment_method");
    expect(
      validateJournalDraft(draft, accounts, [year], false, ["cash"]),
    ).toHaveProperty("payment_method");
    expect(toJournalCreateInput(draft).payment_method).toBe("bank_transfer");
  });

  it("trims optional text and never includes financial year in an update body", () => {
    const draft = balancedDraft();
    const created = toJournalCreateInput(draft);
    expect(created).toEqual({
      financial_year_id: "fy-1",
      entry_date: "2026-04-02",
      name: "Opening journal",
      reference: "ref-1",
      narration: "Opening entry",
      lines: [
        {
          account_id: "cash",
          description: "Cash received",
          debit: "0.10",
          credit: "0.00",
        },
        {
          account_id: "income",
          party_id: "vendor-1",
          description: undefined,
          debit: "0.00",
          credit: "0.10",
        },
      ],
    });
    expect(toJournalUpdateInput(draft)).toMatchObject({
      payment_method: null,
    });
    expect(toJournalUpdateInput(draft)).not.toHaveProperty("financial_year_id");
    expect(() =>
      toJournalCreateInput({
        ...draft,
        lines: [{ ...draft.lines[0]!, debit: "invalid" }, draft.lines[1]!],
      }),
    ).toThrow(TypeError);
  });
});
