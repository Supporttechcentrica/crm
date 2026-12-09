import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PartyDetailPage,
  PartyFormPage,
  PartyListPage,
} from "../features/masters/PartyPages";
import { resetPartyMockData } from "../features/masters/partyMockDataSource";
import {
  partyPaginatorSchema,
  partySchema,
} from "../shared/api/masterSchemas.mjs";

beforeEach(() => {
  vi.stubEnv("VITE_USE_MOCK_API", "true");
  resetPartyMockData();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("Party masters", () => {
  it("defaults to active parties and allows viewing archived parties", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties"]}>
        <Routes>
          <Route
            path="/masters/parties"
            element={
              <PartyListPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("Acme Retail");
    const status = screen.getByLabelText("Status");
    expect(status).toHaveValue("active");
    expect(
      screen.queryByText("Sample both Pvt Ltd 09"),
    ).not.toBeInTheDocument();

    await user.selectOptions(status, "all");
    expect(await screen.findByText("Sample both Pvt Ltd 09")).toBeVisible();
  });

  it("validates a live-shaped party and paginated list", () => {
    expect(
      partySchema.safeParse({
        id: "party-1",
        type: "customer",
        display_name: "ZZ-TEST Party",
        is_active: true,
        addresses: [],
      }).success,
    ).toBe(true);
    expect(
      partyPaginatorSchema.safeParse({
        data: [],
        current_page: 1,
        last_page: 1,
        per_page: 25,
        total: 0,
      }).success,
    ).toBe(true);
  });

  it("renders the paginated list and hides create for viewers", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties"]}>
        <Routes>
          <Route
            path="/masters/parties"
            element={
              <PartyListPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      screen.queryByRole("heading", { name: "Customers and vendors" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New Party" }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Search by display name"), "Acme");
    await waitFor(() => {
      expect(screen.getByText("Acme Retail")).toBeVisible();
      expect(
        screen.queryByText("Sample vendor Pvt Ltd 02"),
      ).not.toBeInTheDocument();
    });
    await user.clear(screen.getByLabelText("Search by display name"));
    await waitFor(() => {
      expect(screen.getByText("Sample vendor Pvt Ltd 02")).toBeVisible();
    });
    await user.selectOptions(screen.getByLabelText("Status"), "active");
    await waitFor(() => {
      expect(screen.getByText("Sample vendor Pvt Ltd 02")).toBeVisible();
    });
    await user.selectOptions(screen.getByLabelText("Rows per page"), "25");
    await waitFor(() => {
      expect(screen.getByText("Sample vendor Pvt Ltd 02")).toBeVisible();
    });
    await user.click(screen.getByRole("button", { name: "Customer" }));
    await waitFor(() => {
      expect(screen.getByText("Acme Retail")).toBeVisible();
      expect(
        screen.queryByText("Sample vendor Pvt Ltd 02"),
      ).not.toBeInTheDocument();
    });
    await user.click(await screen.findByRole("button", { name: "Next" }));
  });

  it("shows customer numbers, sorting options, and confirms role deletion", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/customers"]}>
        <Routes>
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

    expect(
      await screen.findByRole("columnheader", { name: "Customer ID" }),
    ).toBeVisible();
    const acmeRow = screen.getByText("Acme Retail").closest("tr");
    expect(acmeRow).not.toBeNull();
    const acmeActions = within(acmeRow!);
    for (const action of ["View", "Edit", "Delete"]) {
      const control =
        action === "Delete"
          ? acmeActions.getByRole("button", { name: `${action} Acme Retail` })
          : acmeActions.getByRole("link", { name: `${action} Acme Retail` });
      expect(control.querySelector("svg")).toBeInTheDocument();
    }
    expect(acmeRow?.querySelector(".party-avatar")).not.toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent(
      "Customer ID",
    );
    const customerNumberLink = within(screen.getAllByRole("row")[1]).getByRole(
      "link",
      { name: "CUSTOMER-0064" },
    );
    expect(customerNumberLink).toHaveAttribute(
      "href",
      "/masters/parties/fake-party-64",
    );
    expect(customerNumberLink).toBeVisible();

    const sortButton = screen.getByRole("button", { name: /Sort By/ });
    await user.hover(sortButton);
    expect(screen.getByRole("menuitemradio", { name: "Latest" })).toBeVisible();
    await user.unhover(sortButton);
    await user.click(sortButton);
    await user.click(screen.getByRole("menuitemradio", { name: "Oldest" }));
    await waitFor(() => {
      expect(
        within(screen.getAllByRole("row")[1]).getByText("CUSTOMER-0001"),
      ).toBeVisible();
    });

    await user.click(
      screen.getByRole("button", { name: "Delete Acme Retail" }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "This moves the customer out of the active list.",
    );
    await user.click(screen.getByRole("button", { name: "Delete customer" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("Customer deleted successfully.")).toBeVisible();
    });
  });

  it("shows vendor numbers in the vendor table", async () => {
    render(
      <MemoryRouter initialEntries={["/masters/vendors"]}>
        <Routes>
          <Route
            path="/masters/vendors"
            element={
              <PartyListPage
                permissions={["party.view"]}
                companyId="C-101"
                partyType="vendor"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("columnheader", { name: "Vendor ID" }),
    ).toBeVisible();
    expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent(
      "Vendor ID",
    );
    const vendorNumberLink = within(screen.getAllByRole("row")[1]).getByRole(
      "link",
      { name: "VENDOR-0002" },
    );
    expect(vendorNumberLink).toHaveAttribute(
      "href",
      "/masters/parties/fake-party-2",
    );
    expect(vendorNumberLink).toBeVisible();
  });

  it("deletes the current role from a customer/vendor profile", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/masters/parties/fake-party-3",
            state: { partyRole: "customer" },
          },
        ]}
      >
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

    await screen.findByRole("heading", { name: "Sample both Pvt Ltd 03" });
    await user.click(
      screen.getByRole("button", {
        name: "Delete customer Sample both Pvt Ltd 03",
      }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "This removes the customer role from this record.",
    );
    await user.click(screen.getByRole("button", { name: "Delete customer" }));
    await waitFor(() => {
      expect(screen.getByText("Vendor", { exact: true })).toBeVisible();
      expect(screen.getByText("Customer deleted successfully.")).toBeVisible();
    });
  });

  it("shows a readable 404 for an unknown party", async () => {
    render(
      <MemoryRouter initialEntries={["/masters/parties/missing"]}>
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
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Party not found" }),
      ).toBeVisible();
    });
  });

  it("archives and restores a party through confirmation", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties/fake-party-1"]}>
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
    expect(
      screen.getByText(/Archiving marks this record inactive/),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: "Archive" }));
    await user.click(screen.getByRole("button", { name: "Archive party" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Restore" })).toBeVisible();
    });
    await user.click(screen.getByRole("button", { name: "Restore" }));
    await user.click(screen.getByRole("button", { name: "Restore party" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Archive" })).toBeVisible();
    });
  });

  it("creates a party and exercises GSTIN, address and similar-name hints", async () => {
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

    await user.type(screen.getByLabelText(/Display name/), "Acme");
    await waitFor(() => {
      expect(screen.getByText("Similar existing records")).toBeVisible();
    });
    await user.selectOptions(screen.getByLabelText("Type"), "both");
    await user.type(screen.getByLabelText("Legal name"), "ZZ-TEST Legal");
    await user.type(screen.getByLabelText("Email"), "zz-test@example.test");
    await user.type(screen.getByLabelText("Phone"), "9876500001");
    await user.type(screen.getByLabelText("GSTIN"), "27");
    const billingAddress = within(
      screen
        .getByRole("heading", { name: "Billing Address" })
        .closest(".party-address-block")!,
    );
    await user.type(
      billingAddress.getByLabelText("Address line 1"),
      "1 ZZ-TEST Road",
    );
    await user.type(billingAddress.getByLabelText("City"), "Test City");
    await user.type(billingAddress.getByLabelText("Postal code"), "400001");
    await user.click(screen.getByLabelText("Same as billing"));
    await user.click(screen.getByRole("button", { name: "Save Party" }));
  });

  it("shows read-only Party forms without party.manage", () => {
    render(
      <MemoryRouter initialEntries={["/masters/parties/new"]}>
        <Routes>
          <Route
            path="/masters/parties/new"
            element={
              <PartyFormPage permissions={["party.view"]} companyId="C-101" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("read-only");
  });

  it("loads an existing party for editing and supports cancel", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties/fake-party-1/edit"]}>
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
    await waitFor(() => {
      expect(screen.getByDisplayValue(/Acme Retail|Pvt Ltd/)).toBeVisible();
    });
    await user.clear(screen.getByLabelText(/Display name/));
    await user.type(screen.getByLabelText(/Display name/), "ZZ-TEST-Updated");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
  });
});
