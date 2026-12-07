import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = vi.hoisted(() => ({
  summary: vi.fn(),
  list: vi.fn(),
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

vi.mock("../features/masters/partyDocumentsDataSource", () => ({
  getPartyDocumentsDataSource: vi.fn(() => source),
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
  source.list.mockResolvedValue({
    data: [document],
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 1,
  });
  source.upload.mockResolvedValue(document);
  source.logs.mockResolvedValue([]);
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

  it("requires a reason when the received date is backdated and leaves the drawer open", async () => {
    const user = userEvent.setup();
    render(
      <PartyDocumentsSection
        party={party}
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
