import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import { addMoney } from "../shared/lib/money";
import type {
  JournalCreateInput,
  JournalUpdateInput,
} from "../features/accounting/journalLogic";
import {
  JournalDetailPage,
  JournalFormPage,
  JournalListPage,
} from "../features/accounting/JournalPages";
import type {
  JournalAccount,
  JournalDetail,
  JournalFinancialYear,
} from "../features/accounting/journalSchemas";

const mocks = vi.hoisted(() => ({
  getDataSource: vi.fn(),
  getPartyDataSource: vi.fn(),
  getPaymentDataSource: vi.fn(),
  listPaymentMethods: vi.fn(),
  listParties: vi.fn(),
  list: vi.fn(),
  listAccounts: vi.fn(),
  createAccount: vi.fn(),
  listOpenFinancialYears: vi.fn(),
  listFinancialYears: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  post: vi.fn(),
  deleteDraft: vi.fn(),
  generatePdfBlob: vi.fn(),
  downloadGeneratedPdf: vi.fn(),
  uploadGeneratedPdf: vi.fn(),
}));

vi.mock("../features/accounting/journalDataSource", () => ({
  getJournalDataSource: mocks.getDataSource,
}));

vi.mock("../features/masters/partyDataSource", () => ({
  getPartyDataSource: mocks.getPartyDataSource,
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: mocks.getPaymentDataSource,
}));

vi.mock("../features/sales/frontendPdf", async () => {
  const actual = await vi.importActual<
    typeof import("../features/sales/frontendPdf")
  >("../features/sales/frontendPdf");
  return {
    ...actual,
    generateFrontendPdfBlob: mocks.generatePdfBlob,
    downloadFrontendPdf: mocks.downloadGeneratedPdf,
  };
});

vi.mock("../features/sales/pdfUpload", () => ({
  uploadGeneratedPdf: mocks.uploadGeneratedPdf,
}));

const financialYear: JournalFinancialYear = {
  id: "fy-1",
  name: "2026-27",
  start_date: "2020-04-01T00:00:00.000Z",
  end_date: "2030-03-31T00:00:00.000Z",
  status: "open",
  is_current: true,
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
    id: "company-ledger",
    code: "025305501322",
    name: "Example Company",
    type: "asset",
    is_active: true,
    is_group: false,
  },
  {
    id: "sys-ar",
    code: "SYS-AR",
    name: "Trade receivables",
    type: "asset",
    is_active: true,
    is_group: false,
  },
  {
    id: "sys-ap",
    code: "SYS-AP",
    name: "Trade payables",
    type: "liability",
    is_active: true,
    is_group: false,
  },
];

const baseEntry: JournalDetail = {
  id: "journal-1",
  financial_year_id: "fy-1",
  document_type: "journal",
  document_number: null,
  entry_date: "2026-04-02T00:00:00.000Z",
  reference: "ref-1",
  narration: "Opening entry",
  status: "draft",
  total_debit: "100.00",
  total_credit: "100.00",
  created_by: "user-1",
  created_at: "2026-04-02T10:00:00.000Z",
  financial_year: financialYear,
  creator: { name: "Finance user" },
  lines: [
    {
      id: "line-1",
      line_number: 1,
      account_id: "cash",
      description: "Cash",
      debit: "100.00",
      credit: "0.00",
      account: accounts[0],
    },
    {
      id: "line-2",
      line_number: 2,
      account_id: "income",
      description: null,
      debit: "0.00",
      credit: "100.00",
      account: accounts[1],
    },
  ],
};

const source = {
  list: mocks.list,
  listAccounts: mocks.listAccounts,
  createAccount: mocks.createAccount,
  listOpenFinancialYears: mocks.listOpenFinancialYears,
  listFinancialYears: mocks.listFinancialYears,
  get: mocks.get,
  create: mocks.create,
  update: mocks.update,
  post: mocks.post,
  deleteDraft: mocks.deleteDraft,
};

function entryForInput(
  id: string,
  input: JournalCreateInput | JournalUpdateInput,
): JournalDetail {
  const lines = input.lines.map((line, index) => {
    const account = accounts.find((item) => item.id === line.account_id);
    return {
      id: `saved-line-${index + 1}`,
      line_number: index + 1,
      account_id: line.account_id,
      party_id: line.party_id ?? null,
      description: line.description ?? null,
      debit: line.debit,
      credit: line.credit,
      account,
    };
  });
  return {
    ...baseEntry,
    id,
    financial_year_id:
      "financial_year_id" in input
        ? input.financial_year_id
        : baseEntry.financial_year_id,
    entry_date: `${input.entry_date}T00:00:00.000Z`,
    payment_method: input.payment_method ?? null,
    reference: input.reference ?? null,
    narration: input.narration,
    total_debit: addMoney(...lines.map((line) => line.debit)),
    total_credit: addMoney(...lines.map((line) => line.credit)),
    lines,
  };
}

function CurrentRoute() {
  const location = useLocation();
  return (
    <output aria-label="Current route">
      {location.pathname}
      {location.search}
    </output>
  );
}

function renderAt(
  initialEntry: string,
  permissions: Array<"accounting.view" | "accounting.manage"> = [
    "accounting.view",
    "accounting.manage",
  ],
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CurrentRoute />
      <Routes>
        <Route
          path="/accounting/journals"
          element={
            <JournalListPage companyId="company-1" permissions={permissions} />
          }
        />
        <Route
          path="/accounting/journals/new"
          element={
            <JournalFormPage
              companyId="company-1"
              companyNames={["Example Company"]}
              permissions={permissions}
            />
          }
        />
        <Route
          path="/accounting/journals/:id/edit"
          element={
            <JournalFormPage
              companyId="company-1"
              companyNames={["Example Company"]}
              permissions={permissions}
            />
          }
        />
        <Route
          path="/accounting/journals/:id"
          element={
            <JournalDetailPage
              companyId="company-1"
              permissions={permissions}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillBalancedDraft(secondAccountValue = "account:income") {
  await screen.findByLabelText(/^Narration/);
  fireEvent.change(screen.getByLabelText(/^Narration/), {
    target: { value: "Cash opening journal" },
  });
  fireEvent.change(screen.getByLabelText("Account for line 2"), {
    target: { value: secondAccountValue },
  });
  fireEvent.change(screen.getByLabelText("Debit for line 1"), {
    target: { value: "0.10" },
  });
  fireEvent.change(screen.getByLabelText("Credit for line 2"), {
    target: { value: "0.10" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getDataSource.mockResolvedValue(source);
  mocks.getPartyDataSource.mockResolvedValue({ list: mocks.listParties });
  mocks.getPaymentDataSource.mockResolvedValue({
    paymentMethods: mocks.listPaymentMethods,
  });
  mocks.listPaymentMethods.mockResolvedValue([
    { value: "cash", name: "Cash", is_active: true },
    {
      value: "bank_transfer",
      name: "Bank Transfer",
      is_active: true,
    },
  ]);
  mocks.listParties.mockResolvedValue({
    data: [
      {
        id: "party-customer",
        type: "customer",
        display_name: "Acme Customer",
        is_active: true,
        addresses: [],
      },
    ],
    current_page: 1,
    last_page: 1,
    per_page: 100,
    total: 1,
  });
  mocks.list.mockResolvedValue({
    data: [baseEntry],
    current_page: 1,
    last_page: 2,
    per_page: 25,
    total: 26,
  });
  mocks.listAccounts.mockResolvedValue({ data: accounts, capped: false });
  mocks.createAccount.mockImplementation(
    async (_companyId: string, input: { code: string; name: string }) => ({
      id: "new-asset-account",
      ...input,
      type: "asset",
      is_active: true,
      is_group: false,
    }),
  );
  mocks.listOpenFinancialYears.mockResolvedValue([financialYear]);
  mocks.listFinancialYears.mockResolvedValue([
    financialYear,
    {
      ...financialYear,
      id: "fy-closed",
      name: "2025-26",
      status: "closed",
    },
  ]);
  mocks.get.mockResolvedValue(baseEntry);
  mocks.create.mockImplementation(
    async (_companyId: string, input: JournalCreateInput) =>
      entryForInput("journal-created", input),
  );
  mocks.update.mockImplementation(
    async (_companyId: string, id: string, input: JournalUpdateInput) =>
      entryForInput(id, input),
  );
  mocks.post.mockResolvedValue({
    responseStatus: 200,
    journal: {
      ...baseEntry,
      status: "posted",
      document_number: "JV-2026-27-000001",
      posted_at: "2026-04-02T10:00:00.000Z",
      poster: { name: "Finance user" },
    },
  });
  mocks.deleteDraft.mockResolvedValue(undefined);
  mocks.generatePdfBlob.mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  mocks.uploadGeneratedPdf.mockResolvedValue(undefined);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(window, "print").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("journal voucher list and permissions", () => {
  it("shows page filters, server totals, and date-safe voucher values", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [{ ...baseEntry, payment_method: "bank_transfer" }],
      current_page: 2,
      last_page: 2,
      per_page: 50,
      total: 76,
    });
    renderAt(
      "/accounting/journals?status=draft&page=2&per_page=50&financial_year_id=fy-1&from_date=2026-04-01&to_date=2026-04-30",
    );
    expect(await screen.findByText("Opening entry")).toBeVisible();
    expect(screen.getAllByText("Draft").length).toBeGreaterThan(0);
    expect(screen.getByText("02 Apr 2026")).toBeVisible();
    expect(screen.getByText("Bank transfer")).toBeVisible();
    expect(screen.getByText("Showing 51–76 of 76")).toBeVisible();
    expect(mocks.list).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({
        status: "draft",
        page: 2,
        per_page: 50,
        financial_year_id: "fy-1",
        from_date: "2026-04-01",
        to_date: "2026-04-30",
      }),
      expect.any(AbortSignal),
    );
    expect(screen.getByRole("link", { name: "Create voucher" })).toBeVisible();
  });

  it("updates URL-backed filters and page-number pagination", async () => {
    renderAt("/accounting/journals?page=2");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Posted" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toContain(
        "status=posted",
      ),
    );
    expect(screen.getByLabelText("Current route").textContent).not.toContain(
      "page=2",
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toContain(
        "page=2",
      ),
    );
  });

  it("renders posted metadata and applies financial-year and page-size filters", async () => {
    mocks.list.mockResolvedValue({
      data: [
        {
          ...baseEntry,
          status: "posted",
          document_number: "JV-2026-27-000001",
          posted_at: "2026-04-02T10:00:00.000Z",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });
    renderAt("/accounting/journals?from_date=2026-04-01&to_date=2026-04-30");
    expect(await screen.findByText("JV-2026-27-000001")).toBeVisible();
    expect(screen.getAllByText("Posted").length).toBeGreaterThan(0);
    expect(screen.getByText("02 Apr 2026, 3:30 pm IST")).toBeVisible();

    fireEvent.change(screen.getByLabelText("Filter by financial year"), {
      target: { value: "fy-1" },
    });
    fireEvent.change(screen.getByLabelText("Rows per page"), {
      target: { value: "100" },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toContain(
        "per_page=100",
      ),
    );
    expect(screen.getByLabelText("Current route").textContent).toContain(
      "financial_year_id=fy-1",
    );
  });

  it("opens a row with the keyboard and renders the voucher detail", async () => {
    renderAt("/accounting/journals");
    const row = await screen.findByRole("row", {
      name: "Open draft journal voucher",
    });
    fireEvent.keyDown(row, { key: "x" });
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals",
    );
    fireEvent.keyDown(row, { key: "Enter" });
    expect(await screen.findByText("Opening entry")).toBeVisible();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("opens a voucher row with Space", async () => {
    renderAt("/accounting/journals");
    const row = await screen.findByRole("row", {
      name: "Open draft journal voucher",
    });
    fireEvent.keyDown(row, { key: " " });
    expect(await screen.findByText("Opening entry")).toBeVisible();
  });

  it("shows an empty state without management actions to view-only users", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 0,
    });
    renderAt("/accounting/journals", ["accounting.view"]);
    expect(await screen.findByText("No journal vouchers found")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Create voucher" }),
    ).not.toBeInTheDocument();
  });

  it("offers creation from an empty state to managers", async () => {
    mocks.list.mockResolvedValueOnce({
      data: [],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 0,
    });
    renderAt("/accounting/journals");
    expect(await screen.findByText("No journal vouchers found")).toBeVisible();
    expect(
      screen.getAllByRole("link", { name: "Create voucher" }).length,
    ).toBeGreaterThan(0);
  });

  it("retries a throttled journal list", async () => {
    mocks.list.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Wait before retrying.",
        retryAfterSeconds: 0,
      }),
    );
    renderAt("/accounting/journals");
    expect(await screen.findByText("Wait before retrying.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Opening entry")).toBeVisible();
  });

  it("shows a countdown before a throttled list can be retried", async () => {
    mocks.list.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals");
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(screen.getByText("Retry available in 30 seconds.")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument();
  });

  it("normalizes invalid URL pagination and status filters", async () => {
    renderAt("/accounting/journals?status=unknown&page=0&per_page=500");
    await screen.findByText("Opening entry");
    expect(mocks.list).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ status: undefined, page: 1, per_page: 25 }),
      expect.any(AbortSignal),
    );
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("reports failure to load financial-year filter options", async () => {
    mocks.listFinancialYears.mockRejectedValueOnce(
      new ApiError({ status: 503, message: "Financial years unavailable." }),
    );
    renderAt("/accounting/journals");
    expect(
      await screen.findByText("Financial years unavailable."),
    ).toBeVisible();
    expect(await screen.findByText("Opening entry")).toBeVisible();
  });

  it("fails closed without view permission and surfaces API denial", async () => {
    renderAt("/accounting/journals", []);
    expect(
      await screen.findByText(
        "You do not have permission to view journal vouchers.",
      ),
    ).toBeVisible();
    expect(mocks.list).not.toHaveBeenCalled();

    mocks.list.mockRejectedValueOnce(
      new ApiError({
        status: 403,
        message: "The server denied access.",
        requestId: "request-403",
      }),
    );
    renderAt("/accounting/journals");
    expect(await screen.findByText("The server denied access.")).toBeVisible();
    expect(screen.getByText("Request ID: request-403")).toBeVisible();
  });

  it("reports failure to load the journal data source", async () => {
    mocks.getDataSource.mockRejectedValueOnce(
      new Error("Journal service unavailable."),
    );
    renderAt("/accounting/journals");
    expect(
      await screen.findByText("Journal service unavailable."),
    ).toBeVisible();
    expect(mocks.list).not.toHaveBeenCalled();
  });
});

describe("journal voucher create and edit", () => {
  it("explains when no open financial year or selectable account is available", async () => {
    mocks.listAccounts.mockResolvedValueOnce({ data: [], capped: false });
    mocks.listOpenFinancialYears.mockResolvedValueOnce([]);
    renderAt("/accounting/journals/new");
    expect(
      await screen.findByRole("heading", { name: "Create journal voucher" }),
    ).toBeVisible();
    expect(
      await screen.findByText(/No open financial year is available/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Manage financial years" }),
    ).toHaveAttribute("href", "/admin/financial-years");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Post voucher" })).toBeDisabled();
  });

  it("uses the current open year and warns when today's date is outside it", async () => {
    mocks.listOpenFinancialYears.mockResolvedValueOnce([
      {
        ...financialYear,
        id: "fy-future",
        start_date: "2030-04-01T00:00:00.000Z",
        end_date: "2031-03-31T00:00:00.000Z",
      },
    ]);
    renderAt("/accounting/journals/new");
    const yearSelect = await screen.findByLabelText(/^Financial year/);
    expect(yearSelect).toHaveValue("fy-future");
    expect(
      screen.getByText(
        "This date is outside the selected financial year; the server may reject it.",
      ),
    ).toBeVisible();
  });

  it("falls back to the first open year when the date and current year do not match", async () => {
    mocks.listOpenFinancialYears.mockResolvedValueOnce([
      {
        ...financialYear,
        id: "fy-fallback",
        is_current: false,
        start_date: "2030-04-01T00:00:00.000Z",
        end_date: "2031-03-31T00:00:00.000Z",
      },
    ]);
    renderAt("/accounting/journals/new");
    expect(await screen.findByLabelText(/^Financial year/)).toHaveValue(
      "fy-fallback",
    );
  });

  it("fails closed for users without management permission", async () => {
    renderAt("/accounting/journals/new", ["accounting.view"]);
    expect(
      await screen.findByText(
        "You do not have permission to create or edit journal vouchers.",
      ),
    ).toBeVisible();
    expect(mocks.listAccounts).not.toHaveBeenCalled();
  });

  it("creates an asset account and selects its returned ID on the journal line", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    expect(screen.getByLabelText("Account for line 1")).toHaveValue(
      "company-ledger",
    );
    expect(
      screen.getByLabelText("Account for line 1").querySelectorAll("option"),
    ).toHaveLength(1);

    fireEvent.click(
      screen.getByRole("button", { name: "Create asset account" }),
    );
    fireEvent.change(screen.getByLabelText("Account code"), {
      target: { value: "1015" },
    });
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Office Equipment" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create and select" }));

    await waitFor(() =>
      expect(mocks.createAccount).toHaveBeenCalledWith("company-1", {
        code: "1015",
        name: "Office Equipment",
      }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Account for line 2")).toHaveValue(
        "account:new-asset-account",
      ),
    );
    expect(
      screen
        .getByLabelText("Account for line 2")
        .querySelector('option[value="account:new-asset-account"]'),
    ).toHaveTextContent("1015 - Office Equipment (asset)");
  });

  it("loads active payment methods and saves the selected voucher method", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    const methodSelect = screen.getByLabelText(/^Payment method/);
    expect(methodSelect.querySelectorAll("option")).toHaveLength(3);

    fireEvent.change(methodSelect, { target: { value: "bank_transfer" } });
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[1]).toMatchObject({
      payment_method: "bank_transfer",
    });
  });

  it("loads a saved payment method on the edit form and displays it on the voucher", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      payment_method: "bank_transfer",
    });
    const form = renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    expect(screen.getByLabelText(/^Payment method/)).toHaveValue(
      "bank_transfer",
    );

    form.unmount();
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      payment_method: "bank_transfer",
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);
    expect(await screen.findByText("Bank transfer")).toBeVisible();
  });

  it("combines customer and vendor options with accounts on non-company lines", async () => {
    renderAt("/accounting/journals/new");
    await waitFor(() =>
      expect(
        screen
          .getByLabelText("Account for line 2")
          .querySelector('option[value="party-customer:party-customer"]'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Account for line 1")).toHaveValue(
      "company-ledger",
    );
    expect(screen.queryByLabelText("Party for line 2")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Account for line 2"), {
      target: { value: "party-customer:party-customer" },
    });
    await fillBalancedDraft("party-customer:party-customer");
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const input = mocks.create.mock.calls[0]?.[1];
    expect(input.lines[0]).toMatchObject({
      account_id: "company-ledger",
    });
    expect(input.lines[1]).toMatchObject({
      account_id: "sys-ar",
      party_id: "party-customer",
    });
  });

  it("reports failure to load journal sources on the form", async () => {
    mocks.getDataSource.mockRejectedValueOnce(
      new Error("Journal service unavailable."),
    );
    renderAt("/accounting/journals/new");
    expect(
      await screen.findByText("Journal service unavailable."),
    ).toBeVisible();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("retries failed account and financial-year lookups", async () => {
    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError({ status: 503, message: "Account data is unavailable." }),
    );
    renderAt("/accounting/journals/new");
    expect(
      await screen.findByText("Account data is unavailable."),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Reload account and year data" }),
    );
    await screen.findByLabelText(/^Narration/);
    expect(mocks.listAccounts).toHaveBeenCalledTimes(2);
  });

  it("creates with POST, then updates the full lines with PUT", async () => {
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Draft saved.")).toBeVisible();
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals/journal-created/edit",
      ),
    );
    expect(mocks.create).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({
        financial_year_id: "fy-1",
        narration: "Cash opening journal",
        lines: expect.arrayContaining([
          expect.objectContaining({
            account_id: "company-ledger",
            debit: "0.10",
            credit: "0.00",
          }),
        ]),
      }),
    );
    expect(await screen.findByText("Server totals")).toBeVisible();

    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Updated narration" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    const updatePayload = mocks.update.mock.calls[0]?.[2];
    expect(updatePayload).not.toHaveProperty("financial_year_id");
    expect(updatePayload).toMatchObject({
      narration: "Updated narration",
      lines: expect.any(Array),
    });
  });

  it("saves edits before posting an existing draft", async () => {
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Updated before posting" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals/journal-1",
      ),
    );
    expect(mocks.post).toHaveBeenCalledWith("company-1", "journal-1");
    expect(mocks.update.mock.calls[0]?.[2]).toMatchObject({
      narration: "Updated before posting",
    });
  });

  it("deletes an existing draft from the edit page", async () => {
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    await waitFor(() =>
      expect(mocks.deleteDraft).toHaveBeenCalledWith("company-1", "journal-1"),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals",
      ),
    );
  });

  it("respects a cancelled delete confirmation on the edit page", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.deleteDraft).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1/edit",
    );
  });

  it("allows saving an unbalanced draft while keeping Post disabled", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Unbalanced draft" },
    });
    fireEvent.change(screen.getByLabelText("Account for line 2"), {
      target: { value: "account:income" },
    });
    fireEvent.change(screen.getByLabelText("Debit for line 1"), {
      target: { value: "20.00" },
    });
    fireEvent.change(screen.getByLabelText("Credit for line 2"), {
      target: { value: "10.00" },
    });
    expect(screen.getByText(/Out of balance by/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Post voucher" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Draft saved.")).toBeVisible();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("clears the opposite amount only when entering a positive amount", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText("Debit for line 1");
    const debit = screen.getByLabelText("Debit for line 1");
    const credit = screen.getByLabelText("Credit for line 1");
    fireEvent.change(credit, { target: { value: "5.00" } });
    fireEvent.change(debit, { target: { value: "4.00" } });
    expect(credit).toHaveValue("0.00");
    fireEvent.change(credit, { target: { value: "0.00" } });
    expect(debit).toHaveValue("4.00");
  });

  it("validates the narration and focuses an error summary", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Review the highlighted fields before saving this draft.",
    );
    expect(screen.getAllByText("Enter a narration.").length).toBeGreaterThan(0);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("saves changed values before posting and locks a 202 approval result", async () => {
    mocks.post.mockResolvedValueOnce({
      responseStatus: 202,
      journal: baseEntry,
      approval: {
        id: "approval-1",
        action: "journal.post",
        subject_type: "journal_entry",
        subject_id: "journal-created",
        status: "pending",
      },
    });
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "Posting assigns a voucher number, records the entry in the ledger and locks it. Posted vouchers cannot be edited or deleted.",
    );
    expect(await screen.findByText("Submitted for approval")).toBeVisible();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.post).toHaveBeenCalledWith("company-1", "journal-created");
    expect(
      screen.getByText(
        "This voucher remains a draft. Nothing is posted until an approver approves it. Editing, posting, and deletion are disabled while this request is pending.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Post voucher" })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Delete draft" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("approval-1")).toBeVisible();
  });

  it("shows approval metadata without inventing an absent request ID", async () => {
    mocks.post.mockResolvedValueOnce({
      responseStatus: 202,
      journal: baseEntry,
      approval: {
        action: "journal.post",
        subject_type: "journal_entry",
        subject_id: "journal-created",
        status: "pending",
      },
    });
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(await screen.findByText("Submitted for approval")).toBeVisible();
    expect(screen.getByText("journal.post")).toBeVisible();
    expect(screen.getByText("journal-created")).toBeVisible();
    expect(screen.queryByText("Request ID")).not.toBeInTheDocument();
  });

  it("does not save or post when the posting confirmation is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it.each(["network", "timeout"] as const)(
    "shows a duplicate-risk warning after a %s failure without retrying",
    async (kind) => {
      mocks.create.mockRejectedValueOnce(
        new ApiError({
          kind,
          message: kind === "network" ? "offline" : "request timed out",
        }),
      );
      renderAt("/accounting/journals/new");
      await fillBalancedDraft();
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
      expect(
        await screen.findByText(
          "The draft may have been created. Check the draft list before saving again.",
        ),
      ).toBeVisible();
      expect(
        screen.getByRole("link", { name: "Check the draft list" }),
      ).toBeVisible();
      expect(mocks.create).toHaveBeenCalledTimes(1);
    },
  );

  it("maps dotted server validation keys to the account row", async () => {
    mocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        message: "The account is unavailable.",
        errors: {
          "lines.0.account_id": ["Select an active account."],
        },
      }),
    );
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      (await screen.findAllByText("Select an active account.")).length,
    ).toBeGreaterThan(0);
    expect(screen.getByLabelText("Account for line 1")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("preserves the form and shows a plain-text conflict after saving", async () => {
    mocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: "The financial year is closed.",
        requestId: "request-409",
      }),
    );
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      await screen.findByText("The financial year is closed."),
    ).toBeVisible();
    expect(screen.getByText("Request ID: request-409")).toBeVisible();
    expect(screen.getByLabelText(/^Narration/)).toHaveValue(
      "Cash opening journal",
    );
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("shows a Retry-After countdown for throttled writes", async () => {
    mocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals/new");
    await fillBalancedDraft();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(
      screen.getAllByText("Retry available in 30 seconds.").length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  });

  it("confirms internal navigation when the draft is dirty", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Unsaved change" },
    });
    fireEvent.click(screen.getByRole("link", { name: "All vouchers" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "You have unsaved changes. Leave this page?",
    );
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/new",
    );
  });

  it("returns a clean new draft to the voucher list on cancel", async () => {
    renderAt("/accounting/journals/new");
    await screen.findByLabelText(/^Narration/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals",
      ),
    );
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it("keeps a dirty edit open when its cancel confirmation is declined", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1/edit");
    await screen.findByLabelText(/^Narration/);
    fireEvent.change(screen.getByLabelText(/^Narration/), {
      target: { value: "Unsaved edit" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "You have unsaved changes. Leave this page?",
    );
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1/edit",
    );
  });

  it("shows a read-only state for a posted voucher's edit URL", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      status: "posted",
      document_number: "JV-POSTED-1",
    });
    renderAt("/accounting/journals/journal-1/edit");
    expect(
      await screen.findByText("This voucher is posted and cannot be edited."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "View voucher" })).toHaveAttribute(
      "href",
      "/accounting/journals/journal-1",
    );
  });

  it("prevents adding or duplicating lines when an existing voucher has 100", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      lines: Array.from({ length: 100 }, (_, index) => ({
        ...baseEntry.lines[index % 2]!,
        id: `line-${index + 1}`,
        line_number: index + 1,
      })),
    });
    renderAt("/accounting/journals/journal-1/edit");
    const addLine = await screen.findByRole("button", { name: "Add line" });
    expect(addLine).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Duplicate line 100" }),
    ).toBeDisabled();
  });

  it("shows a not-found state for a missing edit voucher", async () => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({
        status: 404,
        message: "The voucher could not be found.",
        requestId: "request-missing",
      }),
    );
    renderAt("/accounting/journals/missing/edit");
    expect(
      await screen.findByText("The voucher could not be found."),
    ).toBeVisible();
    expect(screen.getByText("Request ID: request-missing")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to journal vouchers" }),
    ).toHaveAttribute("href", "/accounting/journals");
  });

  it("shows the account page cap and supports adding, duplicating, and removing lines", async () => {
    mocks.listAccounts.mockResolvedValueOnce({ data: accounts, capped: true });
    renderAt("/accounting/journals/new");
    expect(
      await screen.findByText(/Only the first 10 pages of active accounts/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    expect(screen.getByLabelText("Account for line 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate line 3" }));
    expect(screen.getByLabelText("Account for line 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove line 4" }));
    expect(
      screen.queryByLabelText("Account for line 4"),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove line 3" }));
    expect(
      screen.getByRole("button", { name: "Remove line 1" }),
    ).toBeDisabled();
  });
});

describe("journal voucher details", () => {
  it("downloads and uploads a journal PDF with the saved party email", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      status: "posted",
      lines: [
        {
          ...baseEntry.lines[0],
          party: {
            id: "party-1",
            display_name: "Acme Customer",
            email: "buyer@example.test",
          },
        },
        baseEntry.lines[1],
      ],
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);

    fireEvent.click(
      await screen.findByRole("button", { name: "Download PDF" }),
    );

    await waitFor(() => expect(mocks.uploadGeneratedPdf).toHaveBeenCalled());
    expect(mocks.generatePdfBlob).toHaveBeenCalledWith(
      expect.stringContaining("JOURNAL VOUCHER"),
    );
    expect(mocks.downloadGeneratedPdf).toHaveBeenCalledWith(
      expect.any(Blob),
      "journal-voucher.pdf",
    );
    expect(mocks.uploadGeneratedPdf).toHaveBeenCalledWith(
      "company-1",
      expect.any(Blob),
      "journal-voucher.pdf",
      "journal_voucher",
      "journal-1",
      "buyer@example.test",
    );
  });

  it("prints posted vouchers and hides draft actions from view-only users", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      status: "posted",
      document_number: "JV-2026-27-000001",
      posted_by: "user-1",
      posted_at: "2026-04-02T10:00:00.000Z",
      poster: { name: "Finance user" },
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);
    expect(
      (await screen.findAllByText("JV-2026-27-000001")).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText("Amounts are as recorded by the server."),
    ).toBeVisible();
    expect(screen.getByText("Prepared by")).toBeInTheDocument();
    expect(screen.getByText("Authorized signature")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print voucher" })).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Edit draft" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Post voucher" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Print voucher" }));
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it("posts and deletes only draft vouchers for managers", async () => {
    renderAt("/accounting/journals/journal-1");
    expect(await screen.findByText("Opening entry")).toBeVisible();
    expect(screen.getByRole("link", { name: "Edit draft" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    await waitFor(() =>
      expect(screen.getAllByText("JV-2026-27-000001").length).toBeGreaterThan(
        0,
      ),
    );
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("link", { name: "Edit draft" }),
    ).not.toBeInTheDocument();
  });

  it("confirms draft deletion and returns to the list", async () => {
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    await waitFor(() =>
      expect(mocks.deleteDraft).toHaveBeenCalledWith("company-1", "journal-1"),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Current route").textContent).toBe(
        "/accounting/journals",
      ),
    );
  });

  it("keeps a draft detail visible when posting conflicts with a locked period", async () => {
    mocks.post.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: "This period is locked.",
        requestId: "request-locked",
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(await screen.findByText("This period is locked.")).toBeVisible();
    expect(screen.getByText("Request ID: request-locked")).toBeVisible();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("does not post when the detail confirmation is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.post).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("honors Retry-After when detail posting is throttled", async () => {
    mocks.post.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(
      screen.getAllByText("Retry available in 30 seconds.").length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Post voucher" }),
    ).not.toBeInTheDocument();
  });

  it("locks a detail voucher while its post approval is pending", async () => {
    mocks.post.mockResolvedValueOnce({
      responseStatus: 202,
      journal: baseEntry,
      approval: {
        id: "approval-detail",
        action: "journal.post",
        subject_type: "journal_entry",
        subject_id: "journal-1",
        status: "pending",
      },
    });
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Post voucher" }));
    expect(await screen.findByText("Submitted for approval")).toBeVisible();
    expect(screen.getByText("approval-detail")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Post voucher" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete draft" }),
    ).not.toBeInTheDocument();
  });

  it("retries a throttled detail load", async () => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Wait before retrying.",
        retryAfterSeconds: 0,
      }),
    );
    renderAt("/accounting/journals/journal-1");
    expect(await screen.findByText("Wait before retrying.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Opening entry")).toBeVisible();
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("keeps a detail open and shows an error when draft deletion fails", async () => {
    mocks.deleteDraft.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: "This voucher is no longer a draft.",
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(
      await screen.findByText("This voucher is no longer a draft."),
    ).toBeVisible();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("respects a cancelled detail deletion", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.deleteDraft).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current route").textContent).toBe(
      "/accounting/journals/journal-1",
    );
  });

  it("honors Retry-After when detail deletion is throttled", async () => {
    mocks.deleteDraft.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 30,
      }),
    );
    renderAt("/accounting/journals/journal-1");
    await screen.findByText("Opening entry");
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(await screen.findByText("Too many requests.")).toBeVisible();
    expect(
      screen.getAllByText("Retry available in 30 seconds.").length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Delete draft" }),
    ).not.toBeInTheDocument();
  });

  it("renders fallback values for sparse server voucher details", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      financial_year: undefined,
      reference: null,
      created_by: null,
      created_at: null,
      creator: undefined,
      lines: [
        {
          account_id: "missing-account",
          description: null,
          debit: "1.00",
          credit: "0.00",
        },
        {
          account_id: "another-missing-account",
          description: "",
          debit: "0.00",
          credit: "1.00",
        },
      ],
    });
    renderAt("/accounting/journals/journal-1", ["accounting.view"]);
    expect(await screen.findByText("another-missing-account")).toBeVisible();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.getByText("Prepared by")).toBeVisible();
    expect(screen.getByText("Received / reviewed by")).toBeVisible();
  });

  it.each([
    [403, "The server denied this voucher."],
    [404, "The voucher could not be found."],
  ])("shows an explicit detail error for HTTP %i", async (status, message) => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({ status: status as number, message: message as string }),
    );
    renderAt("/accounting/journals/journal-1");
    expect(await screen.findByText(message as string)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to vouchers" }),
    ).toBeVisible();
  });

  it("fails closed without view permission and reports detail source errors", async () => {
    renderAt("/accounting/journals/journal-1", []);
    expect(
      await screen.findByText(
        "You do not have permission to view journal vouchers.",
      ),
    ).toBeVisible();
    expect(mocks.get).not.toHaveBeenCalled();

    mocks.getDataSource.mockRejectedValueOnce(
      new Error("Journal service unavailable."),
    );
    renderAt("/accounting/journals/journal-1");
    expect(
      await screen.findByText("Journal service unavailable."),
    ).toBeVisible();
  });

  it("keeps posting disabled when server totals are not balanced", async () => {
    mocks.get.mockResolvedValueOnce({
      ...baseEntry,
      total_credit: "99.99",
    });
    renderAt("/accounting/journals/journal-1");
    expect(
      await screen.findByText(
        "This saved draft is not balanced. Edit the voucher before posting.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Post voucher" })).toBeDisabled();
  });

  it("shows a non-retriable server detail error without a back action", async () => {
    mocks.get.mockRejectedValueOnce(
      new ApiError({ status: 500, message: "Journal service failed." }),
    );
    renderAt("/accounting/journals/journal-1");
    expect(await screen.findByText("Journal service failed.")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Back to vouchers" }),
    ).not.toBeInTheDocument();
  });
});
