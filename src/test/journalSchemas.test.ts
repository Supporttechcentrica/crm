import { describe, expect, it } from "vitest";
import {
  journalAccountSchema,
  journalApprovalSchema,
  journalDetailSchema,
  journalFinancialYearSchema,
  journalLineSchema,
  journalSchema,
} from "../features/accounting/journalSchemas";

const journal = {
  id: 21,
  financial_year_id: "fy-1",
  document_type: "journal" as const,
  document_number: null,
  entry_date: "2026-04-02T00:00:00.000Z",
  reference: null,
  narration: "Opening entry",
  status: "draft" as const,
  total_debit: "100.00",
  total_credit: 100,
  created_by: 3,
  posted_by: null,
  created_at: "2026-04-02T10:00:00.000Z",
  posted_at: null,
  financial_year: {
    name: "2026-27",
    start_date: "2026-04-01T00:00:00.000Z",
    end_date: "2027-03-31T00:00:00.000Z",
  },
};

const line = {
  id: 1,
  line_number: 1,
  account_id: 7,
  description: "Cash received",
  debit: "100.00",
  credit: "0.00",
  account: {
    id: 7,
    code: "1001",
    name: "Cash",
    type: "asset",
    is_active: true,
    is_group: false,
  },
};

describe("journal response schemas", () => {
  it("normalizes opaque account and financial-year identifiers", () => {
    expect(journalAccountSchema.parse(line.account).id).toBe("7");
    expect(
      journalFinancialYearSchema.parse(journal.financial_year),
    ).toMatchObject({
      name: "2026-27",
      start_date: "2026-04-01T00:00:00.000Z",
    });
    expect(
      journalFinancialYearSchema.safeParse({
        ...journal.financial_year,
        name: 7,
      }).success,
    ).toBe(false);
  });

  it("accepts line decimal strings and numeric identifiers while rejecting malformed amounts", () => {
    expect(journalLineSchema.parse(line)).toMatchObject({
      id: "1",
      account_id: "7",
      debit: "100.00",
    });
    expect(
      journalLineSchema.safeParse({ ...line, debit: "-1.00" }).success,
    ).toBe(false);
    expect(
      journalLineSchema.safeParse({ ...line, credit: "1.001" }).success,
    ).toBe(false);
    expect(journalLineSchema.safeParse({ ...line, debit: "one" }).success).toBe(
      false,
    );
    expect(
      journalLineSchema.safeParse({ ...line, account_id: null }).success,
    ).toBe(false);
  });

  it("accepts list resources without lines and detailed resources with lines", () => {
    const listRow = journalSchema.parse({
      ...journal,
      documents: [{ id: 8, title: "Evidence", file_name: "evidence.pdf" }],
    });
    expect(listRow.id).toBe("21");
    expect(listRow.total_credit).toBe("100");
    expect(listRow.documents).toMatchObject([
      { id: "8", title: "Evidence", file_name: "evidence.pdf" },
    ]);
    expect(
      journalSchema.safeParse({ ...journal, status: "pending" }).success,
    ).toBe(false);
    expect(
      journalSchema.safeParse({ ...journal, total_debit: "NaN" }).success,
    ).toBe(false);

    const detail = journalDetailSchema.parse({ ...journal, lines: [line] });
    expect(detail.lines[0]?.account_id).toBe("7");
    expect(journalDetailSchema.safeParse(journal).success).toBe(false);
  });

  it("accepts approval metadata and rejects incomplete approval responses", () => {
    const approval = journalApprovalSchema.parse({
      id: 9,
      action: "journal.post",
      subject_type: "journal_entry",
      subject_id: "21",
      status: "pending",
      requested_at: "2026-04-02T10:00:00.000Z",
    });
    expect(approval).toMatchObject({
      id: "9",
      subject_id: "21",
      status: "pending",
      requested_at: "2026-04-02T10:00:00.000Z",
    });
    expect(
      journalApprovalSchema.safeParse({
        action: "journal.post",
        status: "pending",
      }).success,
    ).toBe(false);
  });
});
