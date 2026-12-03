import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountingPage } from "../features/accounting/AccountingPages";
import {
  accountSchema,
  journalSchema,
  trialBalanceSchema,
} from "../shared/api/accountingSchemas.mjs";
import {
  getTrialBalance,
  listAccounts,
  postJournal,
  saveJournal,
} from "../features/accounting/accountingApi";

describe("Phase 3 accounting", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("validates account, journal, and trial balance contracts", () => {
    expect(
      accountSchema.safeParse({
        id: "1",
        code: "1000",
        name: "Cash",
        type: "asset",
        parent_id: null,
        is_group: false,
        is_active: true,
      }).success,
    ).toBe(true);
    expect(
      journalSchema.safeParse({
        id: "1",
        number: null,
        entry_date: "2026-04-02",
        reference: "Opening-1",
        narration: "Initial funds",
        status: "draft",
        lines: [
          { account_id: "1", debit: "100.00", credit: "0.00" },
          { account_id: "2", debit: "0.00", credit: "100.00" },
        ],
      }).success,
    ).toBe(true);
    expect(
      trialBalanceSchema.safeParse({
        financial_year: { id: "1", name: "FY 2026-27" },
        as_of_date: "2026-04-30",
        total_debit: "100.00",
        total_credit: "100.00",
        is_balanced: true,
        data: [
          {
            account_id: "1",
            account_code: "1000",
            account_name: "Cash",
            debit: "100.00",
            credit: "0.00",
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("shows the chart and a posted-only ledger", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AccountingPage
          permissions={["accounting.view", "accounting.manage"]}
        />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Payments" }),
    ).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "View ledger" })[0]);
    expect(screen.getByText(/Posted entries only/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.type(screen.getByLabelText("Search code or name"), "cash");
    expect(screen.getAllByText("Cash").length).toBeGreaterThan(0);
  });

  it("shows issued instead of posted for journal status", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AccountingPage
          permissions={["accounting.view", "accounting.manage"]}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("tab", { name: "Journals" }));
    expect(await screen.findByText("Issued")).toBeInTheDocument();
    expect(screen.queryByText("posted")).not.toBeInTheDocument();
  });

  it("creates a draft, checks balance, and uses decimal-safe totals", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AccountingPage
          permissions={["accounting.view", "accounting.manage"]}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("tab", { name: "Journals" }));
    await user.click(
      screen.getByRole("button", { name: "Create draft journal" }),
    );
    expect(
      screen.getByRole("heading", { name: "Create draft journal" }),
    ).toBeVisible();
    await user.type(screen.getByLabelText("Debit amount"), "50.00");
    await user.type(screen.getByLabelText("Credit amount"), "50.00");
    expect(
      screen.getByText("Debit and credit are balanced."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getAllByText("Draft").length).toBeGreaterThan(1);
    await user.click(screen.getAllByRole("button", { name: "Post" })[0]);
  });

  it("shows balanced trial balance and prevents overlapping period locks", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AccountingPage
          permissions={["accounting.view", "accounting.manage"]}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("tab", { name: "Trial balance" }));
    expect(screen.getAllByText("Balanced").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: "Period locks" }));
    await user.type(screen.getByLabelText("Start date"), "2026-04-15");
    await user.type(screen.getByLabelText("End date"), "2026-04-20");
    await user.type(screen.getByLabelText("Reason"), "Month close");
    await user.click(screen.getByRole("button", { name: "Create lock" }));
    expect(
      screen.getByText("The lock range overlaps an existing lock."),
    ).toBeInTheDocument();
  });

  it("calls the typed accounting endpoints with company scope", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await listAccounts("1", new URLSearchParams({ per_page: "25" }));
    await saveJournal("1", {
      financial_year_id: "1",
      entry_date: "2026-04-15",
      lines: [
        { account_id: "2", debit: "50.00", credit: "0.00" },
        { account_id: "4", debit: "0.00", credit: "50.00" },
      ],
    });
    await postJournal("1", "jv-1");
    await getTrialBalance("1", "1", "2026-04-30");

    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const call of fetchMock.mock.calls) {
      const headers = call[1]?.headers as Headers;
      expect(headers.get("X-Company-ID")).toBe("1");
    }
  });
});
