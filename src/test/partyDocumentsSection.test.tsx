import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = vi.hoisted(() => ({
  summary: vi.fn(),
  list: vi.fn(),
  getDocument: vi.fn(),
  linkedBillStatus: vi.fn(),
  upload: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  enter: vi.fn(),
  recordPayment: vi.fn(),
  cancel: vi.fn(),
  dispute: vi.fn(),
  download: vi.fn(),
  logs: vi.fn(),
}));

const paymentSource = vi.hoisted(() => ({
  paymentMethods: vi.fn(),
  depositAccounts: vi.fn(),
}));

vi.mock("../features/masters/partyDocumentsDataSource", () => ({
  getPartyDocumentsDataSource: vi.fn(() => source),
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: vi.fn(async () => paymentSource),
}));

import { PartyDocumentsSection } from "../features/masters/PartyDocumentsSection";

const party = {
  id: "party-1",
  type: "vendor" as const,
  display_name: "Test supplier",
  is_active: true,
  addresses: [],
};

const summary = {
  party_type: "vendor" as const,
  official_outstanding: "1200.00",
  overdue: { amount: "300.00", count: 2 },
  due_in_7_days: { amount: "450.00", count: 1 },
  awaiting_entry: { count: 1, total: "200.00", oldest_days: 5 },
  agreements_expiring_soon: [],
};

const document = {
  id: "doc-1",
  party_id: "party-1",
  type: "bill" as const,
  title: "Test bill",
  file_name: "bill.pdf",
  status: "not_entered" as const,
  received_on: "2026-12-01",
  waiting_days: 5,
  invoice_no: "INV-1",
  invoice_date: "2026-11-28",
  amount: "200.00",
  paid_amount: "0.00",
  balance: "200.00",
  due_date: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  source.summary.mockResolvedValue(summary);
  source.getDocument.mockResolvedValue(document);
  source.linkedBillStatus.mockResolvedValue("issued");
  source.list.mockResolvedValue({
    data: [document],
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 1,
  });
  source.upload.mockResolvedValue({ document, responseStatus: 201 });
  source.logs.mockResolvedValue([]);
  paymentSource.paymentMethods.mockResolvedValue([
    {
      value: "bank_transfer",
      label: "Bank transfer",
      is_active: true,
      deposit_account_id: 12,
    },
  ]);
  paymentSource.depositAccounts.mockResolvedValue([
    {
      id: 12,
      name: "Operating bank",
      type: "asset",
      is_active: true,
      is_payment_account: true,
      is_group: false,
    },
  ]);
});

describe("Party documents section", () => {
  it("shows separated not-yet-entered totals and permission-gated document actions", async () => {
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.view", "party.manage", "purchase.manage"]}
      />,
    );

    expect(
      await screen.findByText("Official outstanding payable"),
    ).toBeVisible();
    expect(screen.getByText("Not yet in books")).toBeVisible();
    expect(screen.getByText("Waiting 5 days")).toBeVisible();
    expect(screen.getByRole("button", { name: "Enter bill" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Upload document" }),
    ).toBeVisible();
    expect(source.list).toHaveBeenCalledWith(
      "party-1",
      expect.objectContaining({ page: 1, per_page: 10 }),
      expect.any(AbortSignal),
    );
  });

  it("hides mutation actions when the user has view-only access", async () => {
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.view"]}
      />,
    );

    expect(await screen.findByText("bill.pdf")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Upload document" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Enter bill" })).toBeNull();
    expect(screen.getByRole("button", { name: "View details" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Download" })).toBeVisible();
  });

  it("does not offer vendor payment until the linked purchase bill is issued", async () => {
    source.list.mockResolvedValue({
      data: [
        {
          ...document,
          status: "entered",
          linked_bill_id: "purchase-1",
          balance: "50.00",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 10,
      total: 1,
    });
    source.linkedBillStatus.mockResolvedValue("draft");
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.view", "payment.manage"]}
      />,
    );

    expect(await screen.findByText("Linked bill: draft")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record payment" })).toBeNull();
    expect(source.linkedBillStatus).toHaveBeenCalledWith(
      "purchase-1",
      expect.any(AbortSignal),
    );
  });

  it("records vendor payments with configured mode/account and a string amount", async () => {
    const user = userEvent.setup();
    const issuedBillDocument = {
      ...document,
      status: "partially_paid" as const,
      linked_bill_id: "purchase-1",
      balance: "50.00",
    };
    source.list.mockResolvedValue({
      data: [issuedBillDocument],
      current_page: 1,
      last_page: 1,
      per_page: 10,
      total: 1,
    });
    source.recordPayment.mockResolvedValue(issuedBillDocument);
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.view", "payment.manage"]}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Record payment" }),
    );
    const drawer = screen.getByRole("dialog", { name: "Record payment" });
    await user.clear(within(drawer).getByLabelText("Amount"));
    await user.type(within(drawer).getByLabelText("Amount"), "25.00");
    await user.type(within(drawer).getByLabelText("Reference"), "PAY-1");
    await user.click(
      within(drawer).getByRole("button", { name: "Record payment" }),
    );

    await waitFor(() =>
      expect(source.recordPayment).toHaveBeenCalledWith(
        "party-1",
        "doc-1",
        expect.objectContaining({
          amount: "25.00",
          mode: "bank_transfer",
          account_id: 12,
          reference: "PAY-1",
        }),
        expect.any(String),
      ),
    );
  });

  it("requires a reason when a customer received date is backdated", async () => {
    const user = userEvent.setup();
    render(
      <PartyDocumentsSection
        party={{ ...party, type: "customer" }}
        companyId="company-1"
        permissions={["party.manage"]}
      />,
    );
    await user.click(
      await screen.findByRole("button", { name: "Upload document" }),
    );

    const drawer = screen.getByRole("dialog", { name: "Upload document" });
    await user.type(within(drawer).getByLabelText("Title"), "Backdated bill");
    await user.upload(
      within(drawer).getByLabelText(/File/),
      new File(["pdf"], "bill.pdf", { type: "application/pdf" }),
    );
    await user.clear(within(drawer).getByLabelText("Received date"));
    await user.type(
      within(drawer).getByLabelText("Received date"),
      "2020-01-01",
    );
    await user.click(
      within(drawer).getByRole("button", { name: "Upload document" }),
    );

    expect(
      within(drawer).getByLabelText("Reason for backdating"),
    ).toBeRequired();
    expect(source.upload).not.toHaveBeenCalled();
  });

  it("reuses the uploaded invoice date and displays the server-reserved JV", async () => {
    const user = userEvent.setup();
    const uploadedDocument = {
      ...document,
      invoice_date: "2026-12-11",
      journal_voucher_number: "JV/26-27/0001",
    };
    source.upload.mockResolvedValue({
      document: uploadedDocument,
      responseStatus: 201,
    });
    source.enter.mockResolvedValue({
      document: uploadedDocument,
      responseStatus: 200,
    });
    source.download.mockResolvedValue(
      new Blob(["pdf"], { type: "application/pdf" }),
    );
    source.list.mockResolvedValue({
      data: [uploadedDocument],
      current_page: 1,
      last_page: 1,
      per_page: 10,
      total: 1,
    });
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.manage", "purchase.manage"]}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Upload document" }),
    );
    const uploadDrawer = screen.getByRole("dialog", {
      name: "Upload document",
    });
    expect(
      within(uploadDrawer).getByLabelText("Gross invoice total (optional)"),
    ).toBeVisible();
    expect(within(uploadDrawer).queryByLabelText("Received date")).toBeNull();
    expect(within(uploadDrawer).getByLabelText("Type")).toHaveValue("bill");
    await user.type(
      within(uploadDrawer).getByLabelText("Title"),
      "Vendor bill",
    );
    await user.upload(
      within(uploadDrawer).getByLabelText(/File/),
      new File(["pdf"], "bill.pdf", { type: "application/pdf" }),
    );
    await user.type(
      within(uploadDrawer).getByLabelText(/Invoice date/),
      "2026-12-11",
    );
    await user.type(
      within(uploadDrawer).getByLabelText("Gross invoice total (optional)"),
      "118.00",
    );
    const taxDetails = within(uploadDrawer).getByText("Tax details (optional)");
    expect(taxDetails.parentElement).not.toHaveAttribute("open");
    await user.click(taxDetails);
    await user.type(
      within(uploadDrawer).getByLabelText("Taxable amount"),
      "100.00",
    );
    await user.click(
      within(uploadDrawer).getByRole("button", { name: "Upload document" }),
    );

    await waitFor(() => expect(source.upload).toHaveBeenCalledOnce());
    const uploadedForm = source.upload.mock.calls[0][1] as FormData;
    expect(uploadedForm.get("invoice_date")).toBe("2026-12-11");
    expect(uploadedForm.get("type")).toBe("bill");
    expect(uploadedForm.get("title")).toBe("Vendor bill");
    expect(uploadedForm.get("amount")).toBe("118.00");
    expect(uploadedForm.get("taxable_amount")).toBe("100.00");
    expect(uploadedForm.get("received_on")).toBeNull();
    const successDrawer = screen.getByRole("dialog", { name: "Bill uploaded" });
    expect(
      within(successDrawer).getByLabelText("Reserved JV number"),
    ).toHaveValue("JV/26-27/0001");
    expect(
      await screen.findByText("JV/26-27/0001", { selector: "strong" }),
    ).toBeVisible();
    await user.click(
      within(successDrawer).getByRole("button", { name: "Enter bill" }),
    );
    const enterDrawer = screen.getByRole("dialog", { name: "Enter bill" });
    expect(within(enterDrawer).getByLabelText(/Invoice date/)).toHaveValue(
      "2026-12-11",
    );
    expect(within(enterDrawer).getByLabelText(/Invoice no/)).toHaveValue(
      "INV-1",
    );
    await user.click(
      within(enterDrawer).getByRole("button", { name: "Enter bill" }),
    );
    await waitFor(() =>
      expect(source.enter).toHaveBeenCalledWith(
        "party-1",
        "doc-1",
        expect.objectContaining({
          invoice_no: "INV-1",
          invoice_date: "2026-12-11",
          amount: "200.00",
        }),
      ),
    );
  });

  it("shows a 202 vendor upload as pending approval without offering bill entry", async () => {
    const user = userEvent.setup();
    source.upload.mockResolvedValue({
      document: {
        ...document,
        journal_voucher_number: "JV/26-27/0002",
        needs_tax_review: true,
      },
      responseStatus: 202,
    });
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.manage", "purchase.manage"]}
      />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Upload document" }),
    );
    const uploadDrawer = screen.getByRole("dialog", {
      name: "Upload document",
    });
    await user.type(
      within(uploadDrawer).getByLabelText("Title"),
      "Vendor bill",
    );
    await user.upload(
      within(uploadDrawer).getByLabelText(/File/),
      new File(["pdf"], "bill.pdf", { type: "application/pdf" }),
    );
    await user.click(
      within(uploadDrawer).getByRole("button", { name: "Upload document" }),
    );

    const pendingDrawer = await screen.findByRole("dialog", {
      name: "Bill uploaded",
    });
    expect(
      within(pendingDrawer).getByText("The bill upload is pending approval."),
    ).toBeVisible();
    expect(
      within(pendingDrawer).getByLabelText("Reserved JV number"),
    ).toHaveValue("JV/26-27/0002");
    expect(
      within(pendingDrawer).getByText(
        "Tax details need review before bill entry.",
      ),
    ).toBeVisible();
    expect(
      within(pendingDrawer).queryByRole("button", { name: "Enter bill" }),
    ).toBeNull();
  });

  it("opens a document preview from the action list", async () => {
    const user = userEvent.setup();
    source.download.mockResolvedValue(
      new Blob(["pdf"], { type: "application/pdf" }),
    );
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.view"]}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "View doc" }));

    expect(
      await screen.findByRole("dialog", { name: "bill.pdf" }),
    ).toBeVisible();
  });

  it("does not offer entry for agreements or KYC documents", async () => {
    source.list.mockResolvedValue({
      data: [
        { ...document, type: "agreement" },
        {
          ...document,
          id: "doc-kyc",
          type: "other",
          category: "kyc",
          kyc_type: "pan",
        },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 10,
      total: 2,
    });
    render(
      <PartyDocumentsSection
        party={party}
        companyId="company-1"
        permissions={["party.manage", "purchase.manage"]}
      />,
    );

    await screen.findByText("KYC · pan");
    expect(screen.queryByRole("button", { name: "Enter bill" })).toBeNull();
    expect(source.enter).not.toHaveBeenCalled();
  });

  it("requires taxable amount for a GST rate and reports pending approval", async () => {
    const user = userEvent.setup();
    source.enter.mockResolvedValue({ document, responseStatus: 202 });
    render(
      <PartyDocumentsSection
        party={{ ...party, state_code: "27" }}
        companyId="company-1"
        permissions={["party.manage", "purchase.manage"]}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Enter bill" }));
    const drawer = screen.getByRole("dialog", { name: "Enter bill" });
    await user.type(within(drawer).getByLabelText("GST rate"), "18");
    await user.click(
      within(drawer).getByRole("button", { name: "Enter bill" }),
    );

    expect(
      within(drawer).getByText(
        "Taxable amount is required when a GST rate is provided.",
      ),
    ).toBeVisible();
    expect(source.enter).not.toHaveBeenCalled();

    await user.type(within(drawer).getByLabelText(/Taxable amount/), "1000");
    await user.click(
      within(drawer).getByRole("button", { name: "Enter bill" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Pending approval. This bill is not included in totals yet.",
    );
    expect(source.enter).toHaveBeenCalledWith(
      "party-1",
      "doc-1",
      expect.objectContaining({
        taxable_amount: "1000",
        gst_rate: "18",
        place_of_supply: "27",
      }),
    );
  });

  it("requires an accounting direction for both-role parties and refreshes the overview", async () => {
    const user = userEvent.setup();
    const onAccountingChange = vi.fn();
    source.enter.mockResolvedValue({ document, responseStatus: 200 });
    render(
      <PartyDocumentsSection
        party={{ ...party, type: "both" }}
        companyId="company-1"
        permissions={["party.manage", "purchase.manage"]}
        onAccountingChange={onAccountingChange}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Enter bill" }));
    const drawer = screen.getByRole("dialog", { name: "Enter bill" });
    const direction = within(drawer).getByLabelText("Accounting direction");
    expect(direction).toBeRequired();
    await user.selectOptions(direction, "purchase");
    await user.click(
      within(drawer).getByRole("button", { name: "Enter bill" }),
    );

    await waitFor(() => expect(onAccountingChange).toHaveBeenCalledOnce());
    expect(source.enter).toHaveBeenCalledWith(
      "party-1",
      "doc-1",
      expect.objectContaining({ accounting_direction: "purchase" }),
    );
  });
});
