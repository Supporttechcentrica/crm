import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../features/shell/AppShell";
import { ApiError } from "../shared/api/httpClient";

const sourceMocks = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
  getGstDetails: vi.fn(),
}));

const activityMocks = vi.hoisted(() => ({
  salesList: vi.fn(),
  paymentList: vi.fn(),
  paymentHistoryList: vi.fn(),
  outstanding: vi.fn(),
}));

const journalMocks = vi.hoisted(() => ({
  listPartyTransactions: vi.fn(),
}));

const documentMocks = vi.hoisted(() => ({
  summary: vi.fn(),
  list: vi.fn(),
}));

vi.mock("../features/masters/partyDataSource", async () => ({
  getGstDetails: sourceMocks.getGstDetails,
  getPartyDataSource: vi.fn(async () => ({
    list: sourceMocks.list,
    get: sourceMocks.get,
    create: sourceMocks.create,
    update: sourceMocks.update,
    archive: sourceMocks.archive,
    restore: sourceMocks.restore,
  })),
  getStates: vi.fn(async () => [
    { code: "27", name: "Maharashtra" },
    { code: "29", name: "Karnataka" },
  ]),
}));

vi.mock("../features/sales/salesDataSource", () => ({
  getSalesDataSource: vi.fn(async () => ({
    list: activityMocks.salesList,
  })),
}));

vi.mock("../features/payments/paymentDataSource", () => ({
  getPaymentDataSource: vi.fn(async () => ({
    list: activityMocks.paymentList,
    listPartyPayments: activityMocks.paymentHistoryList,
    outstanding: activityMocks.outstanding,
  })),
}));

vi.mock("../features/accounting/journalDataSource", () => ({
  getJournalDataSource: vi.fn(async () => ({
    listPartyTransactions: journalMocks.listPartyTransactions,
  })),
}));

vi.mock("../features/masters/partyDocumentsDataSource", () => ({
  getPartyDocumentsDataSource: vi.fn(() => ({
    summary: documentMocks.summary,
    list: documentMocks.list,
  })),
}));

import {
  PartyDetailPage,
  PartyFormPage,
  PartyListPage,
} from "../features/masters/PartyPages";

const party = {
  id: "party-1",
  type: "customer" as const,
  display_name: "ZZ-TEST Party",
  legal_name: null,
  gstin: null,
  email: null,
  phone: null,
  state_code: "27",
  is_active: true,
  addresses: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  sourceMocks.list.mockResolvedValue({
    data: [party],
    current_page: 1,
    last_page: 1,
    per_page: 25,
    total: 1,
  });
  sourceMocks.get.mockResolvedValue(party);
  sourceMocks.create.mockResolvedValue(party);
  sourceMocks.update.mockResolvedValue(party);
  sourceMocks.archive.mockResolvedValue(undefined);
  sourceMocks.restore.mockResolvedValue(party);
  sourceMocks.getGstDetails.mockResolvedValue({
    legalName: "Example Legal Limited",
    tradeName: "Example Retail",
    addressLine1: "10 Market Road",
    city: "Mumbai",
    postalCode: "400001",
  });
  activityMocks.salesList.mockReset().mockResolvedValue({
    data: [],
    next_cursor: null,
  });
  activityMocks.paymentList.mockReset().mockResolvedValue({
    data: [],
    next_cursor: null,
  });
  activityMocks.paymentHistoryList.mockReset().mockResolvedValue({
    data: [],
    next_cursor: null,
  });
  activityMocks.outstanding.mockReset().mockResolvedValue({
    data: [],
    next_cursor: null,
  });
  journalMocks.listPartyTransactions.mockReset().mockResolvedValue([]);
  documentMocks.summary.mockReset().mockResolvedValue({
    party_type: "customer",
    financial_overview: {
      issued_purchases: "0.00",
      payments_made: "0.00",
      outstanding_payable: "0.00",
      overdue_payable: "0.00",
      advances: "0.00",
    },
    official_outstanding: "0.00",
    overdue: { amount: "0.00", count: 0 },
    due_in_7_days: { amount: "0.00", count: 0 },
    awaiting_entry: { count: 0, total: "0.00", oldest_days: null },
    agreements_expiring_soon: [],
  });
  documentMocks.list.mockReset().mockResolvedValue({
    data: [],
    current_page: 1,
    last_page: 1,
    per_page: 10,
    total: 0,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Party page edge states", () => {
  it("renders enterprise sections for customer and vendor creation", async () => {
    for (const partyType of ["customer", "vendor"] as const) {
      const view = render(
        <MemoryRouter initialEntries={[`/masters/${partyType}s/new`]}>
          <PartyFormPage
            permissions={["party.view", "party.manage"]}
            companyId="C-101"
            defaultType={partyType}
          />
        </MemoryRouter>,
      );

      expect(view.container.querySelector(".party-form-page")).toHaveClass(
        "is-create-form",
      );
      const form = within(view.container);
      expect(
        await form.findByRole("heading", {
          name:
            partyType === "customer"
              ? "Customer Information"
              : "Vendor Information",
        }),
      ).toBeVisible();
      expect(
        form.getByRole("heading", { name: "Basic Details" }),
      ).toBeVisible();
      expect(
        within(
          form.getByRole("region", { name: "Basic Details" }),
        ).getByLabelText("Email"),
      ).toBeVisible();
      expect(
        within(
          form.getByRole("region", { name: "Basic Details" }),
        ).getByLabelText("Phone"),
      ).toBeVisible();
      expect(
        form.getByRole("heading", { name: "Tax Registration" }),
      ).toBeVisible();
      expect(form.getByRole("heading", { name: "Addresses" })).toBeVisible();
      view.unmount();
    }
  });
  it.each([
    ["customer", "customer"],
    ["vendor", "vendor"],
  ] as const)(
    "loads the %s master with its fixed party type",
    async (partyType, expectedType) => {
      render(
        <MemoryRouter initialEntries={[`/masters/${partyType}s`]}>
          <PartyListPage
            permissions={["party.view", "party.manage"]}
            companyId="C-101"
            partyType={partyType}
          />
        </MemoryRouter>,
      );

      expect(await screen.findByText("ZZ-TEST Party")).toBeVisible();
      expect(sourceMocks.list).toHaveBeenCalledWith(
        "C-101",
        expect.objectContaining({ type: expectedType }),
        expect.any(AbortSignal),
      );
      expect(screen.queryByRole("group", { name: "Type" })).toBeNull();
      expect(
        screen.getByRole("button", {
          name: `New ${partyType[0].toUpperCase()}${partyType.slice(1)}`,
        }),
      ).toBeVisible();
    },
  );

  it("creates a vendor from the vendor-specific form", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/vendors/new"]}>
        <PartyFormPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
          defaultType="vendor"
        />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Display name/), "ZZ-TEST Vendor");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(sourceMocks.create).toHaveBeenCalledWith(
      "C-101",
      expect.objectContaining({ type: "vendor" }),
    );
  });

  it("announces a successful customer creation on the customer list", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/customers/new"]}>
        <Routes>
          <Route
            path="/masters/customers/new"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
                defaultType="customer"
              />
            }
          />
          <Route
            path="/masters/customers"
            element={
              <PartyListPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
                partyType="customer"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Display name/), "ZZ-TEST Customer");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Customer created successfully."),
    ).toBeVisible();
    expect(await screen.findByText("ZZ-TEST Party")).toBeVisible();
  });

  it("creates a customer in a side drawer without leaving the customer list", async () => {
    const user = userEvent.setup();
    sourceMocks.create.mockResolvedValueOnce({
      ...party,
      id: "party-new",
      display_name: "New drawer customer",
    });
    render(
      <MemoryRouter initialEntries={["/masters/customers"]}>
        <PartyListPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
          partyType="customer"
        />
      </MemoryRouter>,
    );

    await screen.findByText("ZZ-TEST Party");
    await user.click(screen.getByRole("button", { name: "New Customer" }));

    const drawer = await screen.findByRole("dialog", {
      name: "Create Customer",
    });
    expect(drawer).toBeVisible();
    expect(screen.getByRole("button", { name: "New Customer" })).toBeVisible();

    await user.type(
      screen.getByLabelText(/Display name/),
      "New drawer customer",
    );
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Customer created successfully."),
    ).toBeVisible();
    expect(
      screen.queryByRole("dialog", { name: "Create Customer" }),
    ).not.toBeInTheDocument();
    expect(sourceMocks.list).toHaveBeenCalledTimes(2);
  });

  it("creates a vendor in the same side drawer without leaving the vendor list", async () => {
    const user = userEvent.setup();
    sourceMocks.create.mockResolvedValueOnce({
      ...party,
      id: "vendor-new",
      type: "vendor",
      display_name: "New drawer vendor",
    });
    render(
      <MemoryRouter initialEntries={["/masters/vendors"]}>
        <PartyListPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
          partyType="vendor"
        />
      </MemoryRouter>,
    );

    await screen.findByText("ZZ-TEST Party");
    await user.click(screen.getByRole("button", { name: "New Vendor" }));

    const drawer = await screen.findByRole("dialog", {
      name: "Create Vendor",
    });
    expect(drawer).toBeVisible();
    expect(screen.getByRole("button", { name: "New Vendor" })).toBeVisible();

    await user.type(screen.getByLabelText(/Display name/), "New drawer vendor");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Vendor created successfully."),
    ).toBeVisible();
    expect(
      screen.queryByRole("dialog", { name: "Create Vendor" }),
    ).not.toBeInTheDocument();
    expect(sourceMocks.list).toHaveBeenCalledTimes(2);
  });

  it("preserves complete billing and shipping details when editing a customer", async () => {
    const user = userEvent.setup();
    sourceMocks.get.mockResolvedValueOnce({
      ...party,
      addresses: [
        {
          type: "billing",
          name: "Accounts",
          address_line1: "10 Billing Road",
          address_line2: "Floor 1",
          city: "Mumbai",
          state_code: "27",
          postal_code: "400001",
          country: "IN",
        },
        {
          type: "shipping",
          name: "Warehouse",
          address_line1: "20 Shipping Road",
          address_line2: "Dock 3",
          city: "Pune",
          state_code: "27",
          postal_code: "411001",
          country: "IN",
        },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1/edit"]}>
        <Routes>
          <Route
            path="/masters/parties/:id/edit"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const billingHeading = await screen.findByRole("heading", {
      name: "Billing Address",
    });
    const billingAddress = within(
      billingHeading.closest(".party-address-block")!,
    );
    await user.clear(await billingAddress.findByLabelText("City"));
    await user.type(billingAddress.getByLabelText("City"), "Navi Mumbai");
    await user.click(screen.getByRole("button", { name: "Save Customer" }));

    expect(sourceMocks.update).toHaveBeenCalledWith(
      "C-101",
      "party-1",
      expect.objectContaining({
        billing_address: expect.objectContaining({
          name: "Accounts",
          address_line2: "Floor 1",
          city: "Navi Mumbai",
          postal_code: "400001",
        }),
        shipping_address: expect.objectContaining({
          name: "Warehouse",
          address_line2: "Dock 3",
          city: "Pune",
          postal_code: "411001",
        }),
      }),
    );
    expect(
      await screen.findByText("Customer updated successfully."),
    ).toBeVisible();
  });

  it("does not allow saving an edit form until the customer loads", async () => {
    const user = userEvent.setup();
    sourceMocks.get.mockRejectedValueOnce(
      new ApiError({ status: 503, message: "Customer details unavailable." }),
    );
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1/edit"]}>
        <Routes>
          <Route
            path="/masters/parties/:id/edit"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", {
        name: "Party details could not be loaded",
      }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Save Customer" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByLabelText(/Display name/)).toHaveValue(
      "ZZ-TEST Party",
    );
  });

  it.each([
    [
      "/masters/parties/new",
      "New Party",
      "Create a customer, vendor, or customer and vendor record.",
    ],
    [
      "/masters/parties/party-1/edit",
      "Edit Party",
      "Update customer or vendor details.",
    ],
  ])("shows one shell heading for %s", (path, title, description) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()}>
          <PartyFormPage
            permissions={["party.view", "party.manage"]}
            companyId="C-101"
          />
        </AppShell>
      </MemoryRouter>,
    );

    expect(
      screen.getAllByRole("heading", { name: title, level: 1 }),
    ).toHaveLength(1);
    expect(screen.getByText(description)).toBeVisible();
  });

  it("uses the shell heading without repeating it on the party list", () => {
    render(
      <MemoryRouter initialEntries={["/masters/parties"]}>
        <AppShell userName="Finance Admin" onLogout={vi.fn()}>
          <PartyListPage
            permissions={["party.view", "party.manage"]}
            companyId="C-101"
          />
        </AppShell>
      </MemoryRouter>,
    );

    expect(
      screen.getAllByRole("heading", {
        name: "Customers",
        level: 1,
      }),
    ).toHaveLength(1);
    expect(screen.getByRole("button", { name: "New Party" })).toBeVisible();
  });

  it("shows party sections, removable status chips, and GSTIN copy feedback", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    sourceMocks.list.mockResolvedValue({
      data: [
        { ...party, legal_name: "ZZ-TEST Legal", gstin: "27AAAAA0000A1Z5" },
      ],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });

    render(
      <MemoryRouter initialEntries={["/masters/parties"]}>
        <PartyListPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText("ZZ-TEST Party")).toBeVisible();
    expect(screen.queryByText("ZP")).not.toBeInTheDocument();
    expect(screen.getByText("ZZ-TEST Legal")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Status"), "active");
    expect(
      screen.getByRole("button", { name: /Status: Active/ }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Status: Active/ }));
    expect(
      screen.queryByRole("button", { name: /Status: Active/ }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy GSTIN" }));
    expect(writeText).toHaveBeenCalledWith("27AAAAA0000A1Z5");
    expect(screen.getByRole("status")).toHaveTextContent("GSTIN copied.");
  });

  it("announces clipboard failures without leaving an unhandled rejection", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    sourceMocks.list.mockResolvedValue({
      data: [{ ...party, gstin: "27AAAAA0000A1Z5" }],
      current_page: 1,
      last_page: 1,
      per_page: 25,
      total: 1,
    });

    render(
      <MemoryRouter initialEntries={["/masters/parties"]}>
        <PartyListPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
        />
      </MemoryRouter>,
    );

    await screen.findByText("ZZ-TEST Party");
    await user.click(screen.getByRole("button", { name: "Copy GSTIN" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not copy GSTIN. Check clipboard permissions and try again.",
    );
  });

  it("supports both/archived filters, search hints, and pagination", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PartyListPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
        />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText("Search by display name"), "Z");
    expect(
      screen.getByText("Enter at least 2 characters to search."),
    ).toBeVisible();
    await user.clear(screen.getByLabelText("Search by display name"));
    await user.click(screen.getByRole("button", { name: "Both" }));
    await user.selectOptions(screen.getByLabelText("Status"), "archived");
    await user.selectOptions(screen.getByLabelText("Rows per page"), "100");
    await user.click(screen.getByRole("button", { name: "Previous" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
  });

  it("shows list loading and empty states", async () => {
    sourceMocks.list.mockImplementation(
      () =>
        new Promise((resolve) => {
          window.setTimeout(
            () =>
              resolve({
                data: [],
                current_page: 1,
                last_page: 1,
                per_page: 25,
                total: 0,
              }),
            20,
          );
        }),
    );
    render(
      <MemoryRouter>
        <PartyListPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Loading parties…")).toBeVisible();
    expect(
      await screen.findByRole("heading", { name: "No data found" }),
    ).toBeVisible();
  });

  it("shows list API error and retries", async () => {
    const user = userEvent.setup();
    sourceMocks.list.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        message: "Too many requests.",
        retryAfterSeconds: 12,
      }),
    );
    render(
      <MemoryRouter>
        <PartyListPage permissions={["party.view"]} companyId="C-101" />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", {
        name: "Could not load customers and vendors",
      }),
    ).toBeVisible();
    expect(screen.getByText(/Too many requests/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("ZZ-TEST Party")).toBeVisible();
    expect(
      screen.queryByRole("heading", {
        name: "Could not load customers and vendors",
      }),
    ).not.toBeInTheDocument();
  });

  it("maps 422 dotted keys and keeps entered form values", async () => {
    const user = userEvent.setup();
    sourceMocks.create.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        message: "Validation failed.",
        errors: {
          gstin: ["The GSTIN is invalid."],
          "billing_address.city": ["The city is required."],
        },
        requestId: "request-party-1",
      }),
    );
    render(
      <MemoryRouter initialEntries={["/masters/parties/new"]}>
        <Routes>
          <Route
            path="/masters/parties/new"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(/Display name/), "ZZ-TEST");
    await user.type(screen.getByLabelText("GSTIN"), "27AAAAA0000A1Z5");
    await user.type(
      within(
        screen
          .getByRole("heading", { name: "Billing Address" })
          .closest(".party-address-block")!,
      ).getByLabelText("Address line 1"),
      "1 Road",
    );
    await user.click(screen.getByRole("button", { name: "Save Party" }));
    expect(
      await screen.findByText(/gstin: The GSTIN is invalid/),
    ).toBeVisible();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Request ID: request-party-1",
    );
    expect(screen.getByDisplayValue("ZZ-TEST")).toBeVisible();
  });

  it("autofills a new vendor from GST details without replacing entered values", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties/new"]}>
        <Routes>
          <Route
            path="/masters/parties/new"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    const billingAddress = within(
      screen
        .getByRole("heading", { name: "Billing Address" })
        .closest(".party-address-block")!,
    );

    await user.selectOptions(screen.getByLabelText("Type"), "vendor");
    await user.type(screen.getByLabelText("Legal name"), "Entered Legal Name");
    await user.type(screen.getByLabelText("GSTIN"), "27AAAAA0000A1Z5");
    await user.tab();

    expect(
      await screen.findByText(
        "GST details fetched. Review the filled fields before saving.",
      ),
    ).toBeVisible();
    expect(sourceMocks.getGstDetails).toHaveBeenCalledWith(
      "27AAAAA0000A1Z5",
      expect.any(AbortSignal),
    );
    expect(screen.getByLabelText("Legal name")).toHaveValue(
      "Entered Legal Name",
    );
    expect(screen.getByLabelText(/Display name/)).toHaveValue("Example Retail");
    expect(screen.getByLabelText("State")).toHaveValue("27");
    expect(billingAddress.getByLabelText("Address line 1")).toHaveValue(
      "10 Market Road",
    );
    expect(billingAddress.getByLabelText("City")).toHaveValue("Mumbai");
    expect(billingAddress.getByLabelText("Postal code")).toHaveValue("400001");
  });

  it("replaces previous GST autofill values when the GSTIN changes", async () => {
    const user = userEvent.setup();
    sourceMocks.getGstDetails.mockResolvedValueOnce({
      legalName: "Provider Test Legal",
      tradeName: "Provider Test Retail",
      addressLine1: "Test Road",
      city: "Test City",
      postalCode: "000000",
    });
    render(
      <MemoryRouter initialEntries={["/masters/parties/new"]}>
        <Routes>
          <Route
            path="/masters/parties/new"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    const billingAddress = within(
      screen
        .getByRole("heading", { name: "Billing Address" })
        .closest(".party-address-block")!,
    );

    const gstinInput = screen.getByLabelText("GSTIN");
    await user.type(gstinInput, "00AAAAA0000A1ZT");
    await user.tab();
    expect(
      await screen.findByDisplayValue("Provider Test Retail"),
    ).toBeVisible();
    expect(screen.getByLabelText("Legal name")).toHaveValue(
      "Provider Test Legal",
    );
    expect(billingAddress.getByLabelText("Address line 1")).toHaveValue(
      "Test Road",
    );

    await user.clear(gstinInput);
    await user.type(gstinInput, "27AAAAA0000A1Z5");
    await user.tab();

    expect(await screen.findByDisplayValue("Example Retail")).toBeVisible();
    expect(screen.getByLabelText("Legal name")).toHaveValue(
      "Example Legal Limited",
    );
    expect(billingAddress.getByLabelText("Address line 1")).toHaveValue(
      "10 Market Road",
    );
    expect(billingAddress.getByLabelText("City")).toHaveValue("Mumbai");
    expect(billingAddress.getByLabelText("Postal code")).toHaveValue("400001");
    expect(screen.getByLabelText("State")).toHaveValue("27");
    expect(sourceMocks.getGstDetails).toHaveBeenCalledTimes(2);
  });

  it("surfaces GST lookup failures and allows retry", async () => {
    const user = userEvent.setup();
    sourceMocks.getGstDetails
      .mockRejectedValueOnce(
        new ApiError({
          status: 503,
          message: "The GST provider is not configured.",
        }),
      )
      .mockResolvedValueOnce({
        legalName: "Example Legal Limited",
        tradeName: "Example Retail",
      });
    render(
      <MemoryRouter initialEntries={["/masters/parties/new"]}>
        <Routes>
          <Route
            path="/masters/parties/new"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText("GSTIN"), "27AAAAA0000A1Z5");
    await user.tab();
    expect(
      await within(await screen.findByRole("alert")).findByText(
        "The service is temporarily unavailable. Please try again shortly.",
      ),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retry GST Lookup" }));
    expect(
      await screen.findByText(
        "GST details fetched. Review the filled fields before saving.",
      ),
    ).toBeVisible();
  });

  it("shows detail 404 and read-only detail controls", async () => {
    sourceMocks.get.mockRejectedValueOnce(
      new ApiError({ status: 404, message: "Party not found." }),
    );
    const first = render(
      <MemoryRouter initialEntries={["/masters/parties/missing"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "Party not found" }),
    ).toBeVisible();
    first.unmount();

    sourceMocks.get.mockResolvedValueOnce(party);
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/masters/parties/party-1",
            state: { partyRole: "customer" },
          },
        ]}
      >
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "ZZ-TEST Party" }),
    ).toBeVisible();
    expect(sourceMocks.get).toHaveBeenLastCalledWith(
      "C-101",
      "party-1",
      expect.any(AbortSignal),
      "customer",
    );
    expect(
      screen.queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the customer detail open when archive fails", async () => {
    const user = userEvent.setup();
    sourceMocks.archive.mockRejectedValueOnce(
      new ApiError({
        status: 503,
        message: "Archive is temporarily unavailable.",
      }),
    );
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { name: "ZZ-TEST Party" }),
    ).toBeVisible();
    expect(screen.getByText("ZP")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Archive" }));
    await user.click(screen.getByRole("button", { name: "Archive party" }));

    expect(
      await within(screen.getByRole("dialog")).findByRole("alert"),
    ).toHaveTextContent(
      "The service is temporarily unavailable. Please try again shortly.",
    );
    expect(
      screen.getByRole("heading", { name: "ZZ-TEST Party" }),
    ).toBeVisible();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("renders archived read-only detail and alternate party fields", async () => {
    sourceMocks.get.mockResolvedValueOnce({
      ...party,
      type: "vendor",
      gstin: "29AAAAA0001A1Z5",
      is_active: false,
      addresses: [
        {
          type: "billing",
          address_line1: "1 Billing",
          city: "Billing City",
          postal_code: "400002",
          country: "IN",
        },
        {
          type: "shipping",
          address_line1: "2 Shipping",
          city: "Shipping City",
          postal_code: "400003",
          country: "IN",
        },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Vendor")).toBeVisible();
    expect(screen.getByText("Archived")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Restore" }),
    ).not.toBeInTheDocument();
  });

  it("shows party addresses and complete party-scoped financial totals", async () => {
    sourceMocks.get.mockResolvedValueOnce({
      ...party,
      legal_name: "ZZ-TEST Legal Limited",
      addresses: [
        {
          id: "billing-1",
          type: "billing",
          name: "Accounts",
          address_line1: "10 Market Road",
          address_line2: "Floor 2",
          city: "Mumbai",
          state_code: "27",
          postal_code: "400001",
          country: "IN",
        },
      ],
    });
    activityMocks.salesList.mockImplementation(
      async (_companyId: string, params: { cursor?: string }) =>
        params.cursor === "sales-next"
          ? {
              data: [
                {
                  id: "invoice-2",
                  party_id: "party-1",
                  document_type: "sales_invoice",
                  status: "issued",
                  document_date: "2026-04-02",
                  totals: { grand_total: "500.00" },
                },
              ],
              next_cursor: null,
            }
          : {
              data: [
                {
                  id: "invoice-1",
                  party_id: "party-1",
                  document_type: "sales_invoice",
                  status: "issued",
                  document_date: "2026-04-01",
                  totals: { grand_total: "1000.00" },
                },
              ],
              next_cursor: "sales-next",
            },
    );
    activityMocks.paymentList.mockImplementation(
      async (
        _companyId: string,
        params: { direction?: string; cursor?: string },
      ) =>
        params.cursor === "receipt-next"
          ? {
              data: [
                {
                  id: "receipt-2",
                  direction: "receipt",
                  status: "posted",
                  party_id: "party-1",
                  amount: "400.00",
                  allocated_amount: "250.00",
                },
              ],
              next_cursor: null,
            }
          : {
              data: [
                {
                  id: "receipt-1",
                  direction: "receipt",
                  status: "posted",
                  party_id: "party-1",
                  amount: "300.00",
                  allocated_amount: "300.00",
                  unallocated_amount: "0.00",
                },
              ],
              next_cursor:
                params.direction === "receipt" ? "receipt-next" : null,
            },
    );
    activityMocks.outstanding.mockResolvedValueOnce({
      data: [
        {
          id: "overdue-invoice",
          party_id: "party-1",
          balance: "250.00",
          days_overdue: 8,
        },
        {
          id: "current-invoice",
          party_id: "party-1",
          balance: "100.00",
          days_overdue: 0,
        },
      ],
      next_cursor: null,
    });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "sales.view", "payment.view"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("ZZ-TEST Legal Limited")).toBeVisible();
    expect(screen.getByText("10 Market Road")).toBeVisible();
    expect(screen.getByText("Floor 2")).toBeVisible();
    expect(screen.getByText("Mumbai, Maharashtra, 400001")).toBeVisible();
    expect(screen.getByText("India")).toBeVisible();

    const overview = await screen.findByRole("region", {
      name: "Financial overview",
    });
    expect(within(overview).getByText("Issued sales")).toBeVisible();
    expect(within(overview).getByText("₹ 1,500.00")).toBeVisible();
    expect(within(overview).getByText("Receipts received")).toBeVisible();
    expect(within(overview).getByText("₹ 700.00")).toBeVisible();
    expect(
      within(overview).queryByRole("heading", { name: "Advances" }),
    ).toBeNull();
    expect(
      within(overview).queryByText("Customer advances available"),
    ).toBeNull();
    expect(within(overview).getByText("Outstanding receivable")).toBeVisible();
    expect(within(overview).getByText("₹ 350.00")).toBeVisible();
    expect(within(overview).getByText("Overdue receivable")).toBeVisible();
    expect(within(overview).getByText("₹ 250.00")).toBeVisible();
    expect(activityMocks.salesList).toHaveBeenCalledWith(
      "C-101",
      expect.objectContaining({
        document_type: "sales_invoice",
        status: "issued",
        party_id: "party-1",
        per_page: 100,
      }),
      expect.any(AbortSignal),
    );
    expect(activityMocks.paymentList).toHaveBeenCalledWith(
      "C-101",
      expect.objectContaining({
        direction: "receipt",
        status: "posted",
        party_id: "party-1",
        per_page: "100",
      }),
      expect.any(AbortSignal),
    );
  });

  it("fails closed when the activity API returns another party's record", async () => {
    activityMocks.salesList.mockResolvedValueOnce({
      data: [
        {
          id: "foreign-invoice",
          party_id: "another-party",
          document_type: "sales_invoice",
          status: "issued",
          document_date: "2026-04-01",
          totals: { grand_total: "999999.00" },
        },
      ],
      next_cursor: null,
    });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "sales.view"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Could not load financial activity/),
    ).toHaveTextContent(
      "The server returned activity that does not belong to the selected party.",
    );
    expect(screen.queryByText("₹ 999,999.00")).not.toBeInTheDocument();
  });

  it("shows all customer receipts and party-linked journal vouchers", async () => {
    activityMocks.paymentHistoryList.mockImplementation(
      async (
        _companyId: string,
        _partyId: string,
        _partyType: string,
        _direction: string,
        cursor?: string,
      ) => {
        if (cursor === "receipts-next") {
          return {
            data: [
              {
                id: "receipt-2",
                party_id: "party-1",
                direction: "receipt",
                number: "RCT-002",
                payment_date: "2026-12-09",
                amount: "250.00",
                status: "posted",
              },
            ],
            next_cursor: null,
          };
        }
        return {
          data: [
            {
              id: "receipt-1",
              party_id: "party-1",
              direction: "receipt",
              number: "RCT-001",
              payment_date: "2026-12-08",
              amount: "500.00",
              status: "posted",
            },
          ],
          next_cursor: "receipts-next",
        };
      },
    );
    journalMocks.listPartyTransactions.mockResolvedValue([
      {
        id: "journal-101",
        date: "2026-12-10",
        amount: "2500.00",
        reference_no: "JV-2026-0101",
        description: "Customer invoice settlement",
        status: "posted",
        party_id: "party-1",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "payment.view", "accounting.view"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("link", { name: "RCT-001" }),
    ).toHaveAttribute("href", "/money/receipts/receipt-1");
    expect(screen.getByRole("link", { name: "RCT-002" })).toHaveAttribute(
      "href",
      "/money/receipts/receipt-2",
    );
    expect(screen.getByRole("link", { name: "JV-2026-0101" })).toHaveAttribute(
      "href",
      "/accounting/journals/journal-101",
    );
    expect(activityMocks.paymentHistoryList).toHaveBeenCalledWith(
      "C-101",
      "party-1",
      "customer",
      "receipt",
      undefined,
      expect.any(AbortSignal),
    );
    expect(journalMocks.listPartyTransactions).toHaveBeenCalledWith(
      "C-101",
      "party-1",
      "customer",
      expect.any(AbortSignal),
    );
  });

  it("shows supplier payments and payable balances for vendors", async () => {
    sourceMocks.get.mockResolvedValueOnce({ ...party, type: "vendor" });
    activityMocks.paymentHistoryList.mockResolvedValueOnce({
      data: [
        {
          id: "payment-1",
          party_id: "party-1",
          direction: "payment",
          number: "PAY-001",
          payment_date: "2026-12-10",
          amount: "800.00",
          status: "posted",
        },
      ],
      next_cursor: null,
    });
    documentMocks.summary.mockResolvedValueOnce({
      party_type: "vendor",
      financial_overview: {
        issued_purchases: "900.00",
        payments_made: "800.00",
        outstanding_payable: "300.00",
        overdue_payable: "250.00",
        advances: "100.00",
      },
      official_outstanding: "300.00",
      overdue: { amount: "250.00", count: 1 },
      due_in_7_days: { amount: "0.00", count: 0 },
      awaiting_entry: { count: 0, total: "0.00", oldest_days: null },
      agreements_expiring_soon: [],
    });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "payment.view", "purchase.view"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const overview = await screen.findByRole("region", {
      name: "Financial overview",
    });
    expect(within(overview).getByText("Supplier payments")).toBeVisible();
    expect(within(overview).getByText("₹ 800.00")).toBeVisible();
    expect(
      within(overview).getByText("Supplier advances available"),
    ).toBeVisible();
    expect(within(overview).getByText("₹ 100.00")).toBeVisible();
    expect(within(overview).getByText("Outstanding payable")).toBeVisible();
    expect(within(overview).getByText("₹ 300.00")).toBeVisible();
    expect(within(overview).getByText("Overdue payable")).toBeVisible();
    expect(within(overview).getByText("₹ 250.00")).toBeVisible();
    expect(within(overview).getByText("1 overdue document")).toBeVisible();
    expect(
      await screen.findByRole("link", { name: "PAY-001" }),
    ).toHaveAttribute("href", "/money/receipts/payment-1");
    expect(screen.getAllByText("₹ 300.00")).toHaveLength(2);
    expect(within(overview).queryByText(/posted payment/)).toBeNull();
    expect(within(overview).queryByText(/outstanding bill/)).toBeNull();
    expect(activityMocks.salesList).not.toHaveBeenCalled();
    expect(activityMocks.paymentList).not.toHaveBeenCalled();
    expect(activityMocks.paymentHistoryList).toHaveBeenCalledWith(
      "C-101",
      "party-1",
      "vendor",
      "payment",
      undefined,
      expect.any(AbortSignal),
    );
    expect(activityMocks.outstanding).not.toHaveBeenCalled();
    expect(documentMocks.summary).toHaveBeenCalledTimes(1);
    expect(documentMocks.summary).toHaveBeenCalledWith(
      "party-1",
      expect.any(AbortSignal),
    );
  });

  it("labels vendor journal voucher number, status, and reference", async () => {
    sourceMocks.get.mockResolvedValueOnce({ ...party, type: "vendor" });
    journalMocks.listPartyTransactions.mockResolvedValueOnce([
      {
        id: "journal-245",
        reference_no: "JV/26-27/0001",
        description: "VENDOR-INV-118",
        status: "posted",
        party_id: "party-1",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "accounting.view"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("columnheader", { name: "JV number" }),
    ).toBeVisible();
    expect(
      screen.getByRole("columnheader", { name: "JV status" }),
    ).toBeVisible();
    expect(
      screen.getByRole("columnheader", { name: "JV reference" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "JV/26-27/0001" })).toHaveAttribute(
      "href",
      "/accounting/journals/journal-245",
    );
    expect(screen.getByText("VENDOR-INV-118")).toBeVisible();
    expect(screen.getByText("posted")).toBeVisible();
  });

  it("updates an existing party with a shipping address", async () => {
    const user = userEvent.setup();
    sourceMocks.get.mockResolvedValueOnce({
      ...party,
      addresses: [],
    });
    sourceMocks.update.mockResolvedValueOnce(party);
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1/edit"]}>
        <Routes>
          <Route
            path="/masters/parties/:id/edit"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.clear(await screen.findByLabelText(/Display name/));
    await user.type(screen.getByLabelText(/Display name/), "ZZ-TEST Updated");
    await user.type(
      within(
        screen
          .getByRole("heading", { name: "Shipping Address" })
          .closest(".party-address-block")!,
      ).getByLabelText("Address line 1"),
      "2 Ship",
    );
    await user.click(screen.getByRole("button", { name: "Save Customer" }));
    expect(sourceMocks.update).toHaveBeenCalled();
  });

  it("edits both address types and a vendor GSTIN state prefix", async () => {
    const user = userEvent.setup();
    sourceMocks.get.mockResolvedValueOnce({
      ...party,
      type: "vendor",
      gstin: "29AAAAA0001A1Z5",
      addresses: [
        {
          type: "billing",
          address_line1: "1 Billing",
          city: "Billing City",
          postal_code: "400002",
          country: "IN",
        },
        {
          type: "shipping",
          address_line1: "2 Shipping",
          city: "",
          postal_code: null,
          country: "IN",
        },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1/edit"]}>
        <Routes>
          <Route
            path="/masters/parties/:id/edit"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByDisplayValue("1 Billing")).toBeVisible();
    expect(screen.getByDisplayValue("Billing City")).toBeVisible();
    await user.type(screen.getByLabelText("GSTIN"), "Z");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
  });

  it("restores an already archived party", async () => {
    const user = userEvent.setup();
    sourceMocks.get.mockResolvedValueOnce({ ...party, is_active: false });
    sourceMocks.restore.mockResolvedValueOnce({ ...party, is_active: true });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole("button", { name: "Restore" }));
    expect(
      screen.getByRole("heading", { name: "Restore this party?" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Restore party" }));
    expect(sourceMocks.restore).toHaveBeenCalledWith("C-101", "party-1");
  });

  it("archives and restores with confirmation and Escape", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole("button", { name: "Archive" }));
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: "Archive" }));
    await user.click(screen.getByRole("button", { name: "Archive party" }));
    expect(sourceMocks.archive).toHaveBeenCalledWith("C-101", "party-1");
    await user.click(await screen.findByRole("button", { name: "Restore" }));
    await user.click(screen.getByRole("button", { name: "Restore party" }));
    expect(sourceMocks.restore).toHaveBeenCalledWith("C-101", "party-1");
  });

  it("shows a party with all nullable fields and status conflict", async () => {
    const user = userEvent.setup();
    sourceMocks.get.mockResolvedValueOnce({
      ...party,
      gstin: null,
      email: null,
      phone: null,
      state_code: null,
    });
    sourceMocks.archive.mockRejectedValueOnce(
      new ApiError({ status: 409, message: "Party conflict." }),
    );
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "ZZ-TEST Party" }),
    ).toBeVisible();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Archive" }));
    await user.click(screen.getByRole("button", { name: "Archive party" }));
    expect(await screen.findByText(/Party conflict/)).toBeVisible();
  });

  it("adds, edits and deletes a customer security advance through the data source", async () => {
    const user = userEvent.setup();
    const advance = {
      id: "advance-1",
      customer_id: "party-1",
      description: "Lease deposit",
      amount: "25000.00",
      from_date: "2026-12-01",
      till_date: "2027-11-30",
    };
    sourceMocks.update
      .mockResolvedValueOnce({ ...party, security_advance: advance })
      .mockResolvedValueOnce({
        ...party,
        security_advance: { ...advance, description: "Updated deposit" },
      })
      .mockResolvedValueOnce({ ...party, security_advance: null });
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { name: "ZZ-TEST Party" }),
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Add Security Advance" }),
    );
    await user.type(screen.getByLabelText("Description"), "Lease deposit");
    await user.type(screen.getByLabelText("Amount"), "25000.00");
    await user.type(screen.getByLabelText("From Date"), "2026-12-01");
    await user.type(screen.getByLabelText("Till Date"), "2027-11-30");
    await user.click(
      screen.getByRole("button", { name: "Save Security Advance" }),
    );
    expect(screen.getByText("Lease deposit")).toBeVisible();
    expect(screen.getByText("25000.00")).toBeVisible();
    expect(sourceMocks.update).toHaveBeenNthCalledWith(1, "C-101", "party-1", {
      security_advance: {
        description: "Lease deposit",
        amount: "25000.00",
        from_date: "2026-12-01",
        till_date: "2027-11-30",
      },
    });

    await user.click(
      screen.getByRole("button", { name: "Edit Security Advance" }),
    );
    await user.clear(screen.getByLabelText("Description"));
    await user.type(screen.getByLabelText("Description"), "Updated deposit");
    await user.click(
      screen.getByRole("button", { name: "Save Security Advance" }),
    );
    expect(screen.getByText("Updated deposit")).toBeVisible();
    expect(sourceMocks.update).toHaveBeenNthCalledWith(2, "C-101", "party-1", {
      security_advance: {
        description: "Updated deposit",
        amount: "25000.00",
        from_date: "2026-12-01",
        till_date: "2027-11-30",
      },
    });

    await user.click(
      screen.getByRole("button", { name: "Delete Security Advance" }),
    );
    expect(
      screen.getByRole("dialog", {
        name: "Delete this Security Advance?",
      }),
    ).toBeVisible();
    await user.click(
      within(
        screen.getByRole("dialog", {
          name: "Delete this Security Advance?",
        }),
      ).getByRole("button", { name: "Delete Security Advance" }),
    );
    expect(screen.queryByText("Updated deposit")).not.toBeInTheDocument();
    expect(sourceMocks.update).toHaveBeenNthCalledWith(3, "C-101", "party-1", {
      security_advance: null,
    });
    expect(
      screen.getByRole("button", { name: "Add Security Advance" }),
    ).toBeVisible();
  });

  it.each(["vendor", "both"] as const)(
    "does not show customer security advance controls for %s records",
    async (type) => {
      sourceMocks.get.mockResolvedValueOnce({ ...party, type });
      render(
        <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
          <Routes>
            <Route
              path="/masters/parties/:id"
              element={
                <PartyDetailPage
                  permissions={["party.view", "party.manage"]}
                  companyId="C-101"
                />
              }
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(
        await screen.findByRole("heading", { name: "ZZ-TEST Party" }),
      ).toBeVisible();
      expect(
        screen.queryByRole("heading", { name: "Security Advance" }),
      ).not.toBeInTheDocument();
    },
  );

  it("shows a network create error and keeps form values", async () => {
    const user = userEvent.setup();
    sourceMocks.create.mockRejectedValueOnce(new Error("Network unavailable."));
    render(
      <MemoryRouter initialEntries={["/masters/parties/new"]}>
        <Routes>
          <Route
            path="/masters/parties/new"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(/Display name/), "ZZ-TEST");
    await user.click(screen.getByRole("button", { name: "Save Party" }));
    expect(await screen.findByText("Network unavailable.")).toBeVisible();
    expect(screen.getByDisplayValue("ZZ-TEST")).toBeVisible();
  });

  it("creates with separate shipping and without GSTIN", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties/new"]}>
        <Routes>
          <Route
            path="/masters/parties/new"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(/Display name/), "ZZ");
    await user.type(
      within(
        screen
          .getByRole("heading", { name: "Billing Address" })
          .closest(".party-address-block")!,
      ).getByLabelText("Address line 1"),
      "1 Road",
    );
    await user.type(
      within(
        screen
          .getByRole("heading", { name: "Shipping Address" })
          .closest(".party-address-block")!,
      ).getByLabelText("Address line 1"),
      "2 Road",
    );
    await user.click(screen.getByRole("button", { name: "Save Party" }));
    expect(sourceMocks.create).toHaveBeenCalled();
  });

  it("shows optional security advance fields only when creating a customer", async () => {
    const user = userEvent.setup();
    const view = render(
      <MemoryRouter initialEntries={["/masters/customers/new"]}>
        <PartyFormPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
          defaultType="customer"
        />
      </MemoryRouter>,
    );

    const securityAdvanceToggle = screen.getByRole("checkbox", {
      name: /security advance/i,
    });
    expect(securityAdvanceToggle).not.toBeChecked();
    expect(
      screen.queryByRole("heading", { name: "Security Advance" }),
    ).not.toBeInTheDocument();

    await user.click(securityAdvanceToggle);
    expect(
      screen.getByRole("heading", { name: "Security Advance" }),
    ).toBeVisible();
    await user.type(screen.getByLabelText("Description"), "Lease deposit");
    await user.type(screen.getByLabelText("Amount"), "25000.00");
    await user.type(screen.getByLabelText("From Date"), "2026-12-01");
    await user.type(screen.getByLabelText("Till Date"), "2027-11-30");

    await user.click(securityAdvanceToggle);
    expect(
      screen.queryByRole("heading", { name: "Security Advance" }),
    ).not.toBeInTheDocument();
    await user.click(securityAdvanceToggle);
    expect(screen.getByLabelText("Description")).toHaveValue("Lease deposit");
    expect(screen.getByLabelText("Amount")).toHaveValue("25000.00");
    expect(screen.getByLabelText("From Date")).toHaveValue("2026-12-01");
    expect(screen.getByLabelText("Till Date")).toHaveValue("2027-11-30");

    await user.type(
      screen.getByLabelText(/Display name/),
      "Security Advance Customer",
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    const createPayload = sourceMocks.create.mock.calls[0][1];
    expect(createPayload).toEqual(
      expect.objectContaining({
        type: "customer",
        display_name: "Security Advance Customer",
        security_advance: {
          description: "Lease deposit",
          amount: "25000.00",
          from_date: "2026-12-01",
          till_date: "2027-11-30",
        },
      }),
    );
    view.unmount();

    render(
      <MemoryRouter initialEntries={["/masters/vendors/new"]}>
        <PartyFormPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
          defaultType="vendor"
        />
      </MemoryRouter>,
    );
    expect(
      screen.queryByRole("checkbox", { name: /security advance/i }),
    ).not.toBeInTheDocument();
  });

  it.each(["0.00", "-1.00", "1.234"])(
    "rejects Security Advance amount %s",
    async (amount) => {
      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/masters/customers/new"]}>
          <PartyFormPage
            permissions={["party.view", "party.manage"]}
            companyId="C-101"
            defaultType="customer"
          />
        </MemoryRouter>,
      );
      await user.click(
        screen.getByRole("checkbox", { name: /security advance/i }),
      );
      await user.type(screen.getByLabelText("Amount"), amount);
      await user.type(screen.getByLabelText(/Display name/), "Customer");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByText(
          "security_advance.amount: Enter a positive amount with up to 2 decimal places.",
        ),
      ).toBeVisible();
      expect(sourceMocks.create).not.toHaveBeenCalled();
    },
  );

  it("rejects a Security Advance Till Date earlier than its From Date", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/customers/new"]}>
        <PartyFormPage
          permissions={["party.view", "party.manage"]}
          companyId="C-101"
          defaultType="customer"
        />
      </MemoryRouter>,
    );
    await user.click(
      screen.getByRole("checkbox", { name: /security advance/i }),
    );
    await user.type(screen.getByLabelText("Amount"), "1.00");
    await user.type(screen.getByLabelText("From Date"), "2026-12-02");
    await user.type(screen.getByLabelText("Till Date"), "2026-12-01");
    await user.type(screen.getByLabelText(/Display name/), "Customer");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText(
        "security_advance.till_date: Till Date must be on or after From Date.",
      ),
    ).toBeVisible();
    expect(sourceMocks.create).not.toHaveBeenCalled();
  });

  it("handles edit load error and detail API error", async () => {
    sourceMocks.get.mockRejectedValueOnce(
      new ApiError({ status: 409, message: "Party conflict." }),
    );
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1/edit"]}>
        <Routes>
          <Route
            path="/masters/parties/:id/edit"
            element={
              <PartyFormPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Party conflict/)).toBeVisible();

    sourceMocks.get.mockRejectedValueOnce(
      new ApiError({ status: 500, message: "Service unavailable." }),
    );
    render(
      <MemoryRouter initialEntries={["/masters/parties/party-1"]}>
        <Routes>
          <Route
            path="/masters/parties/:id"
            element={
              <PartyDetailPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: "Party unavailable" }),
    ).toBeVisible();
  });
});
