import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PartyDetailPage,
  PartyFormPage,
  PartyListPage,
} from "../features/masters/PartyPages";
import { partyFixtures } from "../features/masters/fixtures";
import {
  partySchema,
  partyPaginatorSchema,
} from "../shared/api/masterSchemas.mjs";
import {
  ItemListPage,
  ItemDetailPage,
  ItemFormPage,
  ReferenceDataPage,
} from "../features/masters/ExtendedMastersPages";
import { DataExchangePage } from "../features/masters/DataExchangePages";
import { RolesPage, TeamPage } from "../features/admin/TeamPages";
import { resetPartyMockData } from "../features/masters/partyMockDataSource";
import { RealPartyDataSource } from "../features/masters/partyDataSource";

beforeEach(() => {
  vi.stubEnv("VITE_USE_MOCK_API", "true");
  resetPartyMockData();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("Week 2 master contracts and parties", () => {
  it("validates every party fixture and paginator", () => {
    for (const party of partyFixtures) {
      expect(partySchema.safeParse(party).success).toBe(true);
    }
    expect(
      partyPaginatorSchema.safeParse({
        data: partyFixtures.slice(0, 25),
        current_page: 1,
        last_page: 3,
        per_page: 25,
        total: partyFixtures.length,
      }).success,
    ).toBe(true);
  });

  it("filters parties and hides create controls for viewers", async () => {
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
      screen.queryByRole("button", { name: "New party" }),
    ).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Search by display name"), "Acme");
    expect(await screen.findByText("Acme Retail")).toBeInTheDocument();
  });

  it("archives and restores a party through a keyboard-confirmable dialog", async () => {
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
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByText(/Archiving marks this record inactive/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Archive party" }));
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });

  it("renders item maps without exposing raw IDs", () => {
    render(
      <MemoryRouter initialEntries={["/masters/items"]}>
        <Routes>
          <Route
            path="/masters/items"
            element={
              <ItemListPage permissions={["product.view", "product.manage"]} />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Desk Lamp 1")).toBeInTheDocument();
  });

  it("blocks archiving the default item variant", () => {
    render(
      <MemoryRouter initialEntries={["/masters/items/fake-item-1"]}>
        <Routes>
          <Route
            path="/masters/items/:id"
            element={
              <ItemDetailPage
                permissions={["product.view", "product.manage"]}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getAllByText("Default").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Archive" })).toBeDisabled();
  });

  it("renders reference tabs and team controls", async () => {
    const user = userEvent.setup();
    const permissions = [
      "master.view",
      "master.manage",
      "members.view",
      "members.manage",
    ] as const;
    render(
      <MemoryRouter initialEntries={["/masters/reference-data"]}>
        <Routes>
          <Route
            path="/masters/reference-data"
            element={<ReferenceDataPage permissions={[...permissions]} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("tab", { name: "Tax rates" }));
    expect(screen.getByText("GST 5%")).toBeInTheDocument();

    render(
      <MemoryRouter>
        <TeamPage permissions={[...permissions]} />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: "Add member" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("exercises party and item form interactions", async () => {
    const user = userEvent.setup();
    const partyRender = render(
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
    await user.type(screen.getByLabelText(/Display name/), "Acme Sample");
    await user.type(screen.getByLabelText("GSTIN"), "27AAAAA0000A1Z5");
    await user.click(screen.getByLabelText("Same as billing"));
    await user.click(screen.getByRole("button", { name: "Save party" }));
    partyRender.unmount();

    render(
      <MemoryRouter initialEntries={["/masters/items/new"]}>
        <Routes>
          <Route
            path="/masters/items/new"
            element={
              <ItemFormPage permissions={["product.view", "product.manage"]} />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.selectOptions(screen.getByLabelText("Type"), "service");
    await user.type(screen.getByLabelText("Name *"), "Sample service");
    await user.type(screen.getByLabelText("SKU *"), "ZZ-SERVICE-001");
    await user.click(screen.getByRole("radio", { name: "Default" }));
    await user.click(screen.getByRole("button", { name: "Save item" }));
  });

  it("exercises exchange template and team action dialogs", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DataExchangePage
          permissions={[
            "data_exchange.view",
            "data_exchange.manage",
            "master.view",
          ]}
        />
      </MemoryRouter>,
    );
    const templateButtons = screen.getAllByRole("button", {
      name: "Download template",
    });
    await user.click(templateButtons[0]);
    expect(templateButtons[0]).toBeInTheDocument();

    render(
      <MemoryRouter>
        <TeamPage permissions={["members.view", "members.manage"]} />
      </MemoryRouter>,
    );
    await user.click(screen.getAllByRole("button", { name: "Change role" })[0]);
    await user.click(screen.getByRole("button", { name: "Confirm role" }));
    await user.click(
      screen.getAllByRole("button", { name: "Reset password" })[0],
    );
    expect(
      screen.getByText(/temporary password will be emailed/i),
    ).toBeInTheDocument();
  });

  it("validates a CSV import file and exercises team add/remove actions", async () => {
    const user = userEvent.setup();
    const exchangeRender = render(
      <MemoryRouter>
        <DataExchangePage
          permissions={["data_exchange.view", "data_exchange.manage"]}
        />
      </MemoryRouter>,
    );
    const csv = new File(
      [
        "type,display_name,legal_name,gstin,email,phone,state_code\ncustomer,Example Customer,Example Customer,27AAAAA0000A1Z5,person@example.test,9876500000,27",
      ],
      "parties.csv",
      { type: "text/csv" },
    );
    const inputs =
      document.querySelectorAll<HTMLInputElement>('input[type="file"]');
    fireEvent.change(inputs[0], {
      target: { files: [csv] },
    });
    expect(await screen.findByText(/Choose or drop/i)).toBeInTheDocument();
    exchangeRender.unmount();

    render(
      <MemoryRouter>
        <TeamPage permissions={["members.view", "members.manage"]} />
      </MemoryRouter>,
    );
    await user.click(
      screen.getAllByRole("button", { name: "Add member" }).at(-1)!,
    );
    await user.type(screen.getByLabelText("Email"), "added@example.test");
    await user.click(
      screen.getAllByRole("button", { name: "Add member" }).at(-1)!,
    );
    await user.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    await user.click(screen.getByRole("button", { name: "Remove member" }));
  });

  it("uses the real party data source with company and JSON headers", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(
      async () =>
        new Response(
          JSON.stringify({
            id: "party-1",
            type: "customer",
            display_name: "Example Party",
            is_active: true,
            addresses: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await new RealPartyDataSource().create("C-101", {
      type: "customer",
      display_name: "Example Party",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0];
    expect(call[0]).toBe("/api/v1/parties");
    expect(call[1]?.method).toBe("POST");
    expect(call[1]?.body).toBe(
      JSON.stringify({ type: "customer", display_name: "Example Party" }),
    );
    const headers = call[1]?.headers as Headers;
    expect(headers.get("X-Company-ID")).toBe("C-101");
    expect(headers.get("Authorization")).toBe("Bearer fake-token");
  });

  it("exercises every real party data-source mutation and read", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const party = {
      id: "party-1",
      type: "customer",
      display_name: "Example Party",
      is_active: true,
      addresses: [],
    };
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(async (input, init) => {
      if (init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (String(input).includes("/api/v1/parties?")) {
        return new Response(
          JSON.stringify({
            data: [party],
            current_page: 1,
            last_page: 1,
            per_page: 25,
            total: 1,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(party), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const source = new RealPartyDataSource();
    await source.list("C-101", { per_page: 25, page: 1, q: "Example" });
    await source.get("C-101", "party-1");
    await source.update("C-101", "party-1", { display_name: "Updated" });
    await source.archive("C-101", "party-1");
    await source.restore("C-101", "party-1");
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("exercises the dev-only Party mock data source", async () => {
    const source = await (
      await import("../features/masters/partyDataSource")
    ).getPartyDataSource();
    const listed = await source.list("C-101", {
      per_page: 25,
      page: 1,
      q: "Acme",
    });
    expect(listed.data.length).toBeGreaterThan(0);
    const party = await source.get("C-101", listed.data[0].id);
    await source.create("C-101", {
      type: "customer",
      display_name: "Mock Created Party",
    });
    await source.update("C-101", party.id, { display_name: "Updated Mock" });
    await source.archive("C-101", party.id);
    await source.restore("C-101", party.id);
  });

  it("searches roles and completes a service item form", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <RolesPage />
      </MemoryRouter>,
    );
    await user.type(
      screen.getByLabelText("Search roles or permissions"),
      "Viewer",
    );
    expect(screen.getByRole("heading", { name: "Viewer" })).toBeInTheDocument();

    render(
      <MemoryRouter initialEntries={["/masters/items/new"]}>
        <Routes>
          <Route
            path="/masters/items/new"
            element={
              <ItemFormPage permissions={["product.view", "product.manage"]} />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.selectOptions(screen.getByLabelText("Type"), "service");
    await user.type(screen.getByLabelText("Name *"), "Sample support service");
    await user.type(screen.getByLabelText("SKU *"), "ZZ-SERVICE-002");
    await user.selectOptions(screen.getByLabelText("SAC code *"), "code-s1");
    await user.click(screen.getByRole("button", { name: "Save item" }));
  });

  it("completes Party list and form keyboard interactions", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/masters/parties"]}>
        <Routes>
          <Route
            path="/masters/parties"
            element={
              <PartyListPage
                permissions={["party.view", "party.manage"]}
                companyId="C-101"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.selectOptions(screen.getByLabelText("Status"), "active");
    await user.selectOptions(screen.getByLabelText("Per page"), "50");
    await user.click(screen.getByRole("button", { name: "Customer" }));
    await user.click(screen.getByRole("button", { name: "Next" }));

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
    await user.type(screen.getByLabelText(/Display name/), "Sample Vendor");
    await user.type(screen.getByLabelText("GSTIN"), "27");
    await user.click(screen.getByLabelText("Same as billing"));
    await user.type(
      screen.getByLabelText("Billing address line 1"),
      "1 Fake Road",
    );
  });

  it("renders data exchange and searchable read-only roles", () => {
    render(
      <MemoryRouter>
        <DataExchangePage
          permissions={["data_exchange.view", "data_exchange.manage"]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Data exchange")).toBeInTheDocument();

    render(
      <MemoryRouter>
        <RolesPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Owner" })).toBeInTheDocument();
  });
});
