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
      screen.queryByRole("button", { name: "New party" }),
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
    await user.selectOptions(screen.getByLabelText("Per page"), "25");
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
        .getByRole("heading", { name: "Billing address" })
        .closest(".party-address-block")!,
    );
    await user.type(
      billingAddress.getByLabelText("Address line 1"),
      "1 ZZ-TEST Road",
    );
    await user.type(billingAddress.getByLabelText("City"), "Test City");
    await user.type(billingAddress.getByLabelText("Postal code"), "400001");
    await user.click(screen.getByLabelText("Same as billing"));
    await user.click(screen.getByRole("button", { name: "Save party" }));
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
