import { MemoryRouter } from "react-router-dom";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAllCompanyCaches } from "../shared/api/companyCache";
import {
  taxRateInputSchema,
  taxRatePaginatorSchema,
} from "../shared/api/masterSchemas.mjs";
import {
  clearReferenceDataCache,
  getReferenceDataSource,
  RealReferenceDataSource,
} from "../features/masters/referenceDataSource";
import {
  MockReferenceDataSource,
  resetReferenceMockData,
} from "../features/masters/referenceMockDataSource";
import { ReferenceDataPage } from "../features/masters/ReferenceDataPage";
import { MockModeBanner } from "../features/masters/MockModeBanner";

type FetchCall = [RequestInfo | URL, RequestInit | undefined];

function jsonResponse(
  status: number,
  value: unknown,
  headers: HeadersInit = {},
) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...Object.fromEntries(new Headers(headers)),
    },
  });
}

const rate = {
  id: "rate-1",
  name: "GST 18%",
  type: "gst" as const,
  rate: "18",
  is_active: true,
};
const page = (data: unknown[]) => ({
  data,
  current_page: 1,
  last_page: 1,
  per_page: 100,
  total: data.length,
});

function installFetch(responses: Array<Response | (() => Promise<Response>)>) {
  const fetchMock = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error("No mocked response remains.");
    return typeof next === "function" ? next() : next;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function mountPage(
  permissions: ("master.view" | "master.manage")[] = [
    "master.view",
    "master.manage",
  ],
) {
  return render(
    <MemoryRouter>
      <ReferenceDataPage permissions={permissions} companyId="company-1" />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.setItem("finance-crm:token", "test-token");
  vi.stubEnv("VITE_USE_MOCK_API", "false");
  clearAllCompanyCaches();
  clearReferenceDataCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  clearAllCompanyCaches();
  clearReferenceDataCache();
});

describe("tax rates", () => {
  it("preserves TCS section and application metadata from the tax-rate API", () => {
    expect(
      taxRatePaginatorSchema.parse(
        page([
          {
            id: "tcs-206c",
            name: "Collections",
            type: "tcs",
            rate: "1.00",
            section_code: "206C(1H)",
            apply_on: "net",
            is_active: true,
          },
        ]),
      ).data[0],
    ).toMatchObject({
      name: "Collections",
      section_code: "206C(1H)",
      rate: "1.00",
      apply_on: "net",
    });
  });

  it("validates tax-rate input", () => {
    expect(
      taxRateInputSchema.safeParse({
        name: " GST 18% ",
        type: "gst",
        rate: "18",
      }).success,
    ).toBe(true);
    expect(
      taxRateInputSchema.safeParse({
        name: "GST 101%",
        type: "gst",
        rate: "101",
      }).success,
    ).toBe(false);
  });

  it("uses mock data only in development when explicitly enabled", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    expect(await getReferenceDataSource()).toBeInstanceOf(
      MockReferenceDataSource,
    );
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    expect(await getReferenceDataSource()).toBeInstanceOf(
      RealReferenceDataSource,
    );
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    vi.stubEnv("DEV", false);
    expect(await getReferenceDataSource()).toBeInstanceOf(
      RealReferenceDataSource,
    );
  });

  it("uses only the tax-rate API for listing and management", async () => {
    const created = { ...rate, id: "rate-2", name: "GST 5%", rate: "5" };
    const updated = { ...created, name: "GST 5% updated" };
    const fetchMock = installFetch([
      jsonResponse(200, page([rate])),
      jsonResponse(201, { data: created }),
      jsonResponse(200, { data: updated }),
      new Response(null, { status: 204 }),
      jsonResponse(200, { data: { ...updated, is_active: true } }),
    ]);
    const source = new RealReferenceDataSource();

    await expect(
      source.listTaxRates("company-1", { page: 1, per_page: 100 }),
    ).resolves.toMatchObject({ data: [rate] });
    await source.createTaxRate("company-1", {
      name: "GST 5%",
      type: "gst",
      rate: 5,
    });
    await source.updateTaxRate("company-1", "rate-2", {
      name: "GST 5% updated",
      type: "gst",
      rate: 5,
    });
    await source.archiveTaxRate("company-1", "rate-2");
    await source.restoreTaxRate("company-1", "rate-2");

    const calls = fetchMock.mock.calls as FetchCall[];
    expect(calls.map(([input, init]) => [String(input), init?.method])).toEqual(
      [
        [expect.stringContaining("/api/v1/masters/tax-rates"), undefined],
        [expect.stringContaining("/api/v1/masters/tax-rates"), "POST"],
        [expect.stringContaining("/api/v1/masters/tax-rates/rate-2"), "PUT"],
        [expect.stringContaining("/api/v1/masters/tax-rates/rate-2"), "DELETE"],
        [expect.stringContaining("/api/v1/masters/tax-rates/rate-2"), "PATCH"],
      ],
    );
    expect(calls.every(([input]) => !String(input).includes("units"))).toBe(
      true,
    );
    expect(
      calls.every(([input]) => !String(input).includes("hsn-sac-codes")),
    ).toBe(true);
  });
});

describe("ReferenceDataPage", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetReferenceMockData();
  });

  it("shows tax rates only and supports create, edit, archive, and restore", async () => {
    const user = userEvent.setup();
    mountPage();
    expect(await screen.findByText("GST 18%")).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByText("Units")).not.toBeInTheDocument();
    expect(screen.queryByText("HSN/SAC codes")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add tax rate" }));
    await user.type(screen.getByLabelText("Name"), "GST 5%");
    await user.type(screen.getByLabelText("Rate (%)"), "101");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/100/)).toBeVisible();
    await user.clear(screen.getByRole("spinbutton"));
    await user.type(screen.getByRole("spinbutton"), "5");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("GST 5%")).toBeVisible();

    const row = screen.getByRole("row", { name: /GST 5%/ });
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Updated GST");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const updatedRow = await screen.findByRole("row", { name: /Updated GST/ });
    await user.click(
      within(updatedRow).getByRole("button", { name: "Archive" }),
    );
    await user.click(screen.getByRole("button", { name: "Archive tax rate" }));
    const archivedRow = await screen.findByRole("row", { name: /Updated GST/ });
    expect(within(archivedRow).getByText("Archived")).toBeVisible();
    await user.click(
      within(archivedRow).getByRole("button", { name: "Restore" }),
    );
    await user.click(screen.getByRole("button", { name: "Restore tax rate" }));
    const restoredRow = await screen.findByRole("row", { name: /Updated GST/ });
    expect(within(restoredRow).getByText("Active")).toBeVisible();
  });

  it("hides mutations for read-only access", async () => {
    mountPage(["master.view"]);
    expect(await screen.findByText("GST 18%")).toBeVisible();
    expect(screen.getByText("Read-only")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Add tax rate" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
  });

  it("formats API date values and loads them into the edit form", async () => {
    const datedRate = {
      ...rate,
      effective_from: "2024-04-04T00:00:00.000000Z",
      effective_to: "2028-05-01T00:00:00.000000Z",
    };
    vi.spyOn(
      MockReferenceDataSource.prototype,
      "listTaxRates",
    ).mockResolvedValue({
      data: [datedRate],
      current_page: 1,
      last_page: 1,
      per_page: 100,
      total: 1,
    });
    const user = userEvent.setup();
    mountPage();
    const row = await screen.findByRole("row", { name: /GST 18%/ });
    expect(row).not.toHaveTextContent("T00:00:00");
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Effective from")).toHaveValue("2024-04-04");
    expect(screen.getByLabelText("Effective to")).toHaveValue("2028-05-01");
  });

  it("displays load failures and retries", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    installFetch([
      jsonResponse(403, { message: "Forbidden." }),
      jsonResponse(200, page([rate])),
    ]);
    mountPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden.");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("GST 18%")).toBeVisible();
  });

  it("only shows the development mock banner when mock mode is active", () => {
    vi.stubEnv("DEV", true);
    const { rerender } = render(<MockModeBanner />);
    expect(screen.getByText(/Development mock data is enabled/)).toBeVisible();
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    rerender(<MockModeBanner />);
    expect(
      screen.queryByText(/Development mock data is enabled/),
    ).not.toBeInTheDocument();
  });
});
