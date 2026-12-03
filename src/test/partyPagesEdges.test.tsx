import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
});

describe("Party page edge states", () => {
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
        screen.getByRole("button", { name: `New ${partyType}` }),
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
    await user.click(screen.getByRole("button", { name: "Save vendor" }));

    expect(sourceMocks.create).toHaveBeenCalledWith(
      "C-101",
      expect.objectContaining({ type: "vendor" }),
    );
  });

  it.each([
    [
      "/masters/parties/new",
      "New party",
      "Create a customer, vendor, or customer and vendor record.",
    ],
    [
      "/masters/parties/party-1/edit",
      "Edit party",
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
    expect(screen.getByRole("button", { name: "New party" })).toBeVisible();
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
    await user.selectOptions(screen.getByLabelText("Per page"), "100");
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
      await screen.findByRole("heading", { name: "No parties found" }),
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
        name: "Parties could not be loaded",
      }),
    ).toBeVisible();
    expect(screen.getByText(/Too many requests/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retry" }));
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
    await user.type(screen.getByLabelText("GSTIN"), "27BAD");
    await user.type(screen.getByLabelText("Billing address line 1"), "1 Road");
    await user.click(screen.getByRole("button", { name: "Save party" }));
    expect(
      await screen.findByText(/gstin: The GSTIN is invalid/),
    ).toBeVisible();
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
    expect(screen.getByLabelText("Billing address line 1")).toHaveValue(
      "10 Market Road",
    );
    expect(screen.getByLabelText("Billing city")).toHaveValue("Mumbai");
    expect(screen.getByLabelText("Billing postal code")).toHaveValue("400001");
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

    const gstinInput = screen.getByLabelText("GSTIN");
    await user.type(gstinInput, "00AAAAA0000A1ZT");
    await user.tab();
    expect(
      await screen.findByDisplayValue("Provider Test Retail"),
    ).toBeVisible();
    expect(screen.getByLabelText("Legal name")).toHaveValue(
      "Provider Test Legal",
    );
    expect(screen.getByLabelText("Billing address line 1")).toHaveValue(
      "Test Road",
    );

    await user.clear(gstinInput);
    await user.type(gstinInput, "27AAAAA0000A1Z5");
    await user.tab();

    expect(await screen.findByDisplayValue("Example Retail")).toBeVisible();
    expect(screen.getByLabelText("Legal name")).toHaveValue(
      "Example Legal Limited",
    );
    expect(screen.getByLabelText("Billing address line 1")).toHaveValue(
      "10 Market Road",
    );
    expect(screen.getByLabelText("Billing city")).toHaveValue("Mumbai");
    expect(screen.getByLabelText("Billing postal code")).toHaveValue("400001");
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
      await screen.findByText("The GST provider is not configured."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retry GST lookup" }));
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
      await screen.findByRole("heading", { name: "ZZ-TEST Party" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Edit" }),
    ).not.toBeInTheDocument();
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
    await user.type(screen.getByLabelText("Shipping address line 1"), "2 Ship");
    await user.click(screen.getByRole("button", { name: "Save party" }));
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
    await user.click(screen.getByRole("button", { name: "Save party" }));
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
    await user.type(screen.getByLabelText("Billing address line 1"), "1 Road");
    await user.type(screen.getByLabelText("Shipping address line 1"), "2 Road");
    await user.click(screen.getByRole("button", { name: "Save party" }));
    expect(sourceMocks.create).toHaveBeenCalled();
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
