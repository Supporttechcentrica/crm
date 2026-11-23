import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAllCompanyCaches } from "../shared/api/companyCache";
import {
  hsnSacInputSchema,
  taxRateInputSchema,
  unitInputSchema,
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
import type {
  HsnSacInput,
  TaxRateInput,
  UnitInput,
} from "../features/masters/referenceDataSource";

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

const unit = {
  id: "unit-1",
  code: "PCS",
  name: "Pieces",
  symbol: "pc",
  is_active: true,
};
const code = {
  id: "code-1",
  code: "8471",
  type: "hsn",
  description: "Computers",
  is_active: true,
};
const rate = {
  id: "rate-1",
  name: "GST 18%",
  type: "gst",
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
  clearReferenceDataCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  clearReferenceDataCache();
});

describe("reference data schemas and real data source", () => {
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

  it.each([
    [
      "unit requires code and name",
      unitInputSchema,
      { code: "", name: "" },
      false,
    ],
    [
      "unit accepts a symbol",
      unitInputSchema,
      { code: "PCS", name: "Pieces", symbol: "pc" },
      true,
    ],
    [
      "HSN allows supported digit lengths",
      hsnSacInputSchema,
      { type: "hsn", code: "12345678" },
      true,
    ],
    [
      "HSN rejects unsupported digit lengths",
      hsnSacInputSchema,
      { type: "hsn", code: "123" },
      false,
    ],
    [
      "SAC requires six digits",
      hsnSacInputSchema,
      { type: "sac", code: "998314" },
      true,
    ],
    [
      "SAC rejects non-six-digit values",
      hsnSacInputSchema,
      { type: "sac", code: "99831" },
      false,
    ],
    [
      "tax rate accepts 0 and 100",
      taxRateInputSchema,
      { name: "GST", type: "gst", rate: "0" },
      true,
    ],
    [
      "tax rate rejects empty or above 100",
      taxRateInputSchema,
      { name: "GST", type: "gst", rate: "" },
      false,
    ],
    [
      "tax rate rejects above 100",
      taxRateInputSchema,
      { name: "GST", type: "gst", rate: "100.01" },
      false,
    ],
  ])("%s", (_label, schema, value, valid) => {
    expect(schema.safeParse(value).success).toBe(valid);
  });

  it("sends ETags, serves 304 from memory, and invalidates after a write", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, page([unit]), { ETag: '"unit-v1"' }),
      new Response(null, { status: 304 }),
      jsonResponse(201, { data: { ...unit, id: "unit-2" } }),
      jsonResponse(200, page([unit]), { ETag: '"unit-v2"' }),
    ]);
    const source = new RealReferenceDataSource();

    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).resolves.toMatchObject({
      data: [unit],
    });
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).resolves.toMatchObject({
      data: [unit],
    });
    const secondHeaders = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(secondHeaders.get("If-None-Match")).toBe('"unit-v1"');
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "/api/v1/masters/units?per_page=100&page=1",
    );

    await source.createUnit("company-1", { code: "BOX", name: "Box" });
    expect(fetchMock.mock.calls[2][1]?.method).toBe("POST");
    const createHeaders = new Headers(fetchMock.mock.calls[2][1]?.headers);
    expect(createHeaders.get("Authorization")).toBe("Bearer test-token");
    expect(createHeaders.get("X-Company-ID")).toBe("company-1");
    expect(createHeaders.get("Content-Type")).toBe("application/json");
    expect(fetchMock.mock.calls[2][1]?.body).toBe(
      JSON.stringify({ code: "BOX", name: "Box" }),
    );

    await source.listUnits("company-1", { page: 1, per_page: 100 });
    expect(
      new Headers(fetchMock.mock.calls[3][1]?.headers).get("If-None-Match"),
    ).toBeNull();
  });

  it.each([
    ["units", "listUnits", "/api/v1/masters/units", page([unit])],
    [
      "HSN/SAC",
      "listHsnSacCodes",
      "/api/v1/masters/hsn-sac-codes",
      page([code]),
    ],
    ["tax rates", "listTaxRates", "/api/v1/masters/tax-rates", page([rate])],
  ] as const)(
    "uses scoped headers and accepts both response wrappers for %s",
    async (_name, method, path, body) => {
      const fetchMock = installFetch([jsonResponse(200, body)]);
      const source = new RealReferenceDataSource();
      await source[method]("company-1", { page: 1, per_page: 100 });
      const [url, init] = fetchMock.mock.calls[0] as FetchCall;
      expect(String(url)).toContain(path);
      expect(init?.method).toBeUndefined();
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );
      expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
    },
  );

  it.each([
    ["bare paginator", page([unit])],
    ["wrapped paginator", { data: page([unit]) }],
  ])("adapts a %s response", async (_name, response) => {
    installFetch([jsonResponse(200, response)]);
    await expect(
      new RealReferenceDataSource().listUnits("company-1", {
        page: 1,
        per_page: 100,
      }),
    ).resolves.toMatchObject({ data: [unit] });
  });

  it.each([
    ["bare item", unit],
    ["wrapped item", { data: unit }],
  ])("adapts a %s mutation response", async (_name, response) => {
    installFetch([jsonResponse(201, response)]);
    await expect(
      new RealReferenceDataSource().createUnit("company-1", {
        code: "PCS",
        name: "Pieces",
      }),
    ).resolves.toMatchObject({ id: "unit-1", code: "PCS" });
  });

  it("rejects malformed mutation payloads with an explicit contract error", async () => {
    installFetch([jsonResponse(201, null)]);
    await expect(
      new RealReferenceDataSource().createUnit("company-1", {
        code: "BOX",
        name: "Box",
      }),
    ).rejects.toMatchObject({ kind: "contract", status: 502 });
  });

  it.each([
    [
      "unit",
      "createUnit",
      { code: "BOX", name: "Box" },
      { ...unit, id: "unit-2" },
      "POST",
      "/api/v1/masters/units",
    ],
    [
      "unit",
      "updateUnit",
      { code: "BOX", name: "Box" },
      unit,
      "PUT",
      "/api/v1/masters/units/unit-1",
    ],
    [
      "HSN",
      "createHsnSacCode",
      { code: "1234", type: "hsn" },
      code,
      "POST",
      "/api/v1/masters/hsn-sac-codes",
    ],
    [
      "SAC",
      "updateHsnSacCode",
      { code: "998314", type: "sac" },
      code,
      "PUT",
      "/api/v1/masters/hsn-sac-codes/code-1",
    ],
    [
      "tax",
      "createTaxRate",
      { name: "GST", type: "gst", rate: "18" },
      rate,
      "POST",
      "/api/v1/masters/tax-rates",
    ],
    [
      "tax",
      "updateTaxRate",
      { name: "GST", type: "gst", rate: "18" },
      rate,
      "PUT",
      "/api/v1/masters/tax-rates/rate-1",
    ],
  ] as const)(
    "sends %s mutation method, path, and JSON body",
    async (_name, method, input, result, httpMethod, path) => {
      const fetchMock = installFetch([jsonResponse(200, { data: result })]);
      const source = new RealReferenceDataSource();
      if (method === "createUnit") {
        await source.createUnit("company-1", input as UnitInput);
      } else if (method === "updateUnit") {
        await source.updateUnit("company-1", "unit-1", input as UnitInput);
      } else if (method === "createHsnSacCode") {
        await source.createHsnSacCode("company-1", input as HsnSacInput);
      } else if (method === "updateHsnSacCode") {
        await source.updateHsnSacCode(
          "company-1",
          "code-1",
          input as HsnSacInput,
        );
      } else if (method === "createTaxRate") {
        await source.createTaxRate("company-1", input as TaxRateInput);
      } else {
        await source.updateTaxRate(
          "company-1",
          "rate-1",
          input as TaxRateInput,
        );
      }
      const [url, init] = fetchMock.mock.calls[0] as FetchCall;
      expect(String(url)).toBe(path);
      expect(init?.method).toBe(httpMethod);
      expect(init?.body).toBe(
        JSON.stringify({
          ...input,
          ...(method.includes("TaxRate") ? { rate: 18 } : {}),
        }),
      );
    },
  );

  it("restores via PATCH, archives via DELETE, and scopes both requests", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, { data: unit }),
      new Response(null, { status: 204 }),
      jsonResponse(200, { data: code }),
      new Response(null, { status: 204 }),
      jsonResponse(200, { data: rate }),
      new Response(null, { status: 204 }),
    ]);
    const source = new RealReferenceDataSource();
    await source.restoreUnit("company-1", "unit-1");
    await source.archiveUnit("company-1", "unit-1");
    await source.restoreHsnSacCode("company-1", "code-1");
    await source.archiveHsnSacCode("company-1", "code-1");
    await source.restoreTaxRate("company-1", "rate-1");
    await source.archiveTaxRate("company-1", "rate-1");
    expect(fetchMock.mock.calls.map((call) => call[1]?.method)).toEqual([
      "PATCH",
      "DELETE",
      "PATCH",
      "DELETE",
      "PATCH",
      "DELETE",
    ]);
    expect(fetchMock.mock.calls[0][1]?.body).toBe('{"is_active":true}');
    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init?.headers).get("X-Company-ID")).toBe("company-1");
    }
  });

  it("clears cached ETags when switching companies", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, page([unit]), { ETag: '"one"' }),
      jsonResponse(200, page([unit]), { ETag: '"two"' }),
      jsonResponse(200, page([unit]), { ETag: '"three"' }),
    ]);
    const source = new RealReferenceDataSource();
    await source.listUnits("company-1", { page: 1, per_page: 100 });
    await source.listUnits("company-2", { page: 1, per_page: 100 });
    await source.listUnits("company-1", { page: 1, per_page: 100 });
    expect(
      fetchMock.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get("If-None-Match"),
      ),
    ).toEqual([null, null, null]);
  });

  it("keeps an ETag scoped to its exact list page", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, page([unit]), { ETag: '"unit-page-1"' }),
      jsonResponse(200, page([unit]), { ETag: '"unit-page-2"' }),
      new Response(null, { status: 304 }),
    ]);
    const source = new RealReferenceDataSource();
    await source.listUnits("company-1", { page: 1, per_page: 100 });
    await source.listUnits("company-1", { page: 2, per_page: 100 });
    await source.listUnits("company-1", { page: 1, per_page: 100 });
    expect(
      new Headers(fetchMock.mock.calls[1][1]?.headers).get("If-None-Match"),
    ).toBeNull();
    expect(
      new Headers(fetchMock.mock.calls[2][1]?.headers).get("If-None-Match"),
    ).toBe('"unit-page-1"');
  });

  it("clears ETags with the shared logout cache cleanup", async () => {
    const fetchMock = installFetch([
      jsonResponse(200, page([unit]), { ETag: '"unit-before-logout"' }),
      jsonResponse(200, page([unit]), { ETag: '"unit-after-logout"' }),
    ]);
    const source = new RealReferenceDataSource();
    await source.listUnits("company-1", { page: 1, per_page: 100 });
    clearAllCompanyCaches();
    await source.listUnits("company-1", { page: 1, per_page: 100 });
    expect(
      new Headers(fetchMock.mock.calls[1][1]?.headers).get("If-None-Match"),
    ).toBeNull();
  });

  it("uses the supplied abort signal and rejects an uncacheable 304 response", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    vi.stubGlobal("fetch", fetchMock);
    const source = new RealReferenceDataSource();
    const controller = new AbortController();
    const pending = source.listUnits(
      "company-1",
      { page: 1, per_page: 100 },
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: "aborted" });
    clearReferenceDataCache();
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).rejects.toMatchObject({ kind: "contract", status: 502 });
  });

  it("maps dotted validation errors and propagates 404, 409, 429, network, and malformed data", async () => {
    installFetch([
      jsonResponse(422, {
        message: "Invalid.",
        errors: { "billing_address.city": ["Required."] },
      }),
      jsonResponse(404, { message: "Missing." }),
      jsonResponse(409, { message: "Conflict." }),
      jsonResponse(429, { message: "Slow down." }, { "Retry-After": "9" }),
      new Response("{", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      jsonResponse(200, { data: [] }),
      async () => {
        throw new TypeError("Network unavailable.");
      },
    ]);
    const source = new RealReferenceDataSource();
    await expect(
      source.createUnit("company-1", { code: "X", name: "X" }),
    ).rejects.toMatchObject({
      status: 422,
      errors: { "billing_address.city": ["Required."] },
    });
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 9,
    });
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).rejects.toMatchObject({ kind: "parse" });
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).rejects.toMatchObject({ kind: "contract", status: 502 });
    await expect(
      source.listUnits("company-1", { page: 1, per_page: 100 }),
    ).rejects.toMatchObject({ kind: "network" });
  });

  it("uses the mocked data source for local CRUD and keeps mock sources separate", async () => {
    resetReferenceMockData();
    const source = new MockReferenceDataSource();
    const created = await source.createUnit("company-1", {
      code: "ZZ",
      name: "Test",
    });
    expect(
      (await source.listUnits("company-1", { page: 1, per_page: 100 })).data[0],
    ).toMatchObject(created);
    await source.archiveUnit("company-1", created.id);
    expect(
      (
        await source.listUnits("company-1", { page: 1, per_page: 100 })
      ).data.find((item) => item.id === created.id)?.is_active,
    ).toBe(false);
    await source.restoreUnit("company-1", created.id);
    await expect(
      source.updateUnit("company-1", "missing", { code: "X", name: "X" }),
    ).rejects.toThrow("404");
    await source.createHsnSacCode("company-1", { code: "1234", type: "hsn" });
    await source.updateHsnSacCode("company-1", "mock-code-1", {
      code: "998314",
      type: "sac",
    });
    await source.archiveHsnSacCode("company-1", "mock-code-1");
    await source.restoreHsnSacCode("company-1", "mock-code-1");
    await source.createTaxRate("company-1", {
      name: "GST",
      type: "gst",
      rate: 5,
    });
    await source.updateTaxRate("company-1", "mock-rate-1", {
      name: "New",
      type: "cess",
      rate: 2,
    });
    await source.archiveTaxRate("company-1", "mock-rate-1");
    await source.restoreTaxRate("company-1", "mock-rate-1");
    expect(
      (await source.listHsnSacCodes("company-1", { page: 1, per_page: 100 }))
        .total,
    ).toBe(3);
    expect(
      (await source.listTaxRates("company-1", { page: 1, per_page: 100 }))
        .total,
    ).toBe(2);
  });
});

describe("ReferenceDataPage", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetReferenceMockData();
  });

  describe("MockModeBanner", () => {
    it("only identifies development mock mode", () => {
      vi.stubEnv("DEV", true);
      const { rerender } = render(<MockModeBanner />);
      expect(
        screen.getByText(/Development mock data is enabled/),
      ).toBeVisible();
      vi.stubEnv("DEV", false);
      vi.stubEnv("VITE_USE_MOCK_API", "true");
      rerender(<MockModeBanner />);
      expect(
        screen.queryByText(/Development mock data is enabled/),
      ).not.toBeInTheDocument();
      vi.stubEnv("DEV", true);
      rerender(<MockModeBanner />);
      expect(
        screen.getByText(/Development mock data is enabled/),
      ).toBeVisible();
      vi.stubEnv("VITE_USE_MOCK_API", "false");
      rerender(<MockModeBanner />);
      expect(
        screen.queryByText(/Development mock data is enabled/),
      ).not.toBeInTheDocument();
    });
  });

  it("renders mock banner and switches among reference tabs", async () => {
    mountPage();
    expect(await screen.findByText("PCS")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Development mock data",
    );
    await userEvent.click(screen.getByRole("tab", { name: "HSN/SAC codes" }));
    expect(await screen.findByText("8471")).toBeVisible();
    await userEvent.click(screen.getByRole("tab", { name: "Tax rates" }));
    expect(await screen.findByText("GST 18%")).toBeVisible();
  });

  it("creates and validates HSN/SAC and tax-rate records, then edits and archives them", async () => {
    const user = userEvent.setup();
    mountPage();
    await screen.findByText("PCS");
    await user.click(screen.getByRole("tab", { name: "HSN/SAC codes" }));
    await user.click(screen.getByRole("button", { name: "Add HSN/SAC code" }));
    await user.selectOptions(screen.getByLabelText("Type"), "sac");
    await user.type(screen.getByLabelText("Code"), "123");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("SAC must contain exactly 6 digits."),
    ).toBeVisible();
    await user.clear(screen.getByLabelText(/Code/));
    await user.type(screen.getByLabelText(/Code/), "999999");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("999999")).toBeVisible();

    const row = screen.getByRole("row", { name: /999999/ });
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    expect(screen.getByDisplayValue("999999")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(within(row).getByRole("button", { name: "Archive" }));
    await waitFor(() =>
      expect(within(row).getByText("Archived")).toBeVisible(),
    );
    await user.click(within(row).getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(within(row).getByText("Active")).toBeVisible());

    await user.click(screen.getByRole("tab", { name: "Tax rates" }));
    await user.click(screen.getByRole("button", { name: "Add tax rate" }));
    await user.type(screen.getByLabelText("Name"), "Invalid");
    await user.type(screen.getByLabelText("Rate (%)"), "101");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/<=100/)).toBeVisible();
    await user.clear(screen.getByLabelText(/Rate \(%\)/));
    await user.type(screen.getByLabelText(/Rate \(%\)/), "18");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Invalid")).toBeVisible();
  }, 15000);

  it("updates and toggles archival for each reference-data type", async () => {
    const user = userEvent.setup();
    mountPage();
    const unitRow = await screen.findByRole("row", { name: /PCS/ });
    await user.click(within(unitRow).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Pieces updated");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Pieces updated")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /PCS/ })).getByRole("button", {
        name: "Archive",
      }),
    );
    expect(await screen.findByText("Archived")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /PCS/ })).getByRole("button", {
        name: "Restore",
      }),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole("row", { name: /PCS/ })).getByText("Active"),
      ).toBeVisible(),
    );

    await user.click(screen.getByRole("tab", { name: "HSN/SAC codes" }));
    const codeRow = await screen.findByRole("row", { name: /8471/ });
    await user.click(within(codeRow).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Description"));
    await user.type(screen.getByLabelText("Description"), "Updated goods");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Updated goods")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /8471/ })).getByRole("button", {
        name: "Archive",
      }),
    );
    expect(await screen.findByText("Archived")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /8471/ })).getByRole("button", {
        name: "Restore",
      }),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole("row", { name: /8471/ })).getByText("Active"),
      ).toBeVisible(),
    );

    await user.click(screen.getByRole("tab", { name: "Tax rates" }));
    const rateRow = await screen.findByRole("row", { name: /GST 18%/ });
    await user.click(within(rateRow).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Updated GST");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Updated GST")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /Updated GST/ })).getByRole(
        "button",
        { name: "Archive" },
      ),
    );
    expect(await screen.findByText("Archived")).toBeVisible();
    await user.click(
      within(screen.getByRole("row", { name: /Updated GST/ })).getByRole(
        "button",
        { name: "Restore" },
      ),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole("row", { name: /Updated GST/ })).getByText(
          "Active",
        ),
      ).toBeVisible(),
    );
  });

  it("hides mutations for read-only access", async () => {
    mountPage(["master.view"]);
    expect(await screen.findByText("PCS")).toBeVisible();
    expect(screen.getByText("Read-only")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Add unit" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
  });

  it("displays server errors and retries without hiding the failure", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(403, { message: "Forbidden." }))
      .mockResolvedValueOnce(jsonResponse(200, page([unit])));
    vi.stubGlobal("fetch", fetchMock);
    mountPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden.");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("PCS")).toBeVisible();
  });

  it("maps mutation validation errors and keeps the form available for retry", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    const createdUnit = {
      ...unit,
      id: "unit-2",
      code: "BOX",
      name: "Box",
    };
    installFetch([
      jsonResponse(200, page([unit])),
      jsonResponse(422, {
        message: "Invalid unit.",
        errors: { code: ["That code is already in use."] },
      }),
      jsonResponse(201, { data: createdUnit }),
      jsonResponse(200, page([unit, createdUnit])),
    ]);
    const user = userEvent.setup();
    mountPage();
    await screen.findByText("PCS");
    await user.click(screen.getByRole("button", { name: "Add unit" }));
    await user.type(screen.getByLabelText("Code"), "BOX");
    await user.type(screen.getByLabelText("Name"), "Box");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("That code is already in use."),
    ).toBeVisible();
    expect(await screen.findByText("Invalid unit.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("BOX")).toBeVisible();
  });

  it("reports archive failures instead of silently retaining stale state", async () => {
    vi.spyOn(
      MockReferenceDataSource.prototype,
      "archiveUnit",
    ).mockRejectedValueOnce(new Error("Archive denied."));
    mountPage();
    const row = await screen.findByRole("row", { name: /PCS/ });
    await userEvent.click(within(row).getByRole("button", { name: "Archive" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Archive denied.",
    );
  });

  it("shows loading, empty, and validation states", async () => {
    const listUnits = vi
      .spyOn(MockReferenceDataSource.prototype, "listUnits")
      .mockResolvedValue({
        data: [],
        current_page: 1,
        last_page: 1,
        per_page: 100,
        total: 0,
      });
    const user = userEvent.setup();
    mountPage();
    expect(screen.getByText("Loading reference data…")).toBeVisible();
    expect(await screen.findByText("No reference data found")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Add unit" }));
    await user.clear(screen.getByLabelText("Code"));
    await user.clear(screen.getByLabelText("Name"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findAllByText(
        "Too small: expected string to have >=1 characters",
      ),
    ).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    listUnits.mockRestore();
    await user.click(screen.getByRole("button", { name: "Add unit" }));
    await user.type(screen.getByLabelText("Code"), "ZZ-UNIT");
    await user.type(screen.getByLabelText("Name"), "Test unit");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("ZZ-UNIT")).toBeVisible();
    const row = screen.getByRole("row", { name: /ZZ-UNIT/ });
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Updated unit");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Updated unit")).toBeVisible();
  });
});
