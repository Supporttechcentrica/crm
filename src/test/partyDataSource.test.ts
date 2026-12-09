import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import { RealPartyDataSource } from "../features/masters/partyDataSource";
import {
  MockPartyDataSource,
  mockStates,
  resetPartyMockData,
} from "../features/masters/partyMockDataSource";
import {
  getGstDetails,
  getGstStates,
  getStates,
} from "../features/masters/partyDataSource";

const party = {
  id: "party-1",
  type: "customer",
  customer_number: "CUSTOMER-0001",
  display_name: "ZZ-TEST Party",
  is_active: true,
  addresses: [],
};

function jsonResponse(status: number, payload: unknown, headers?: HeadersInit) {
  const extraHeaders =
    headers instanceof Headers
      ? Object.fromEntries(headers.entries())
      : ((headers as Record<string, string>) ?? {});
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}

describe("RealPartyDataSource", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("builds list queries and company/auth headers", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse(200, {
        data: [party],
        current_page: 1,
        last_page: 1,
        per_page: 25,
        total: 1,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await new RealPartyDataSource().list(
      "C-101",
      {
        q: "ZZ",
        type: "customer",
        is_active: true,
        per_page: 25,
        page: 2,
      },
      new AbortController().signal,
    );
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.customer_number).toBe("CUSTOMER-0001");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "/api/v1/parties?q=ZZ&type=customer&is_active=true&per_page=25&page=2",
    );
    expect(init?.method).toBeUndefined();
    const headers = init?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer fake-token");
    expect(headers.get("X-Company-ID")).toBe("C-101");
  });

  it("serializes an inactive party filter as a boolean-compatible query value", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse(200, {
        data: [],
        current_page: 1,
        last_page: 1,
        per_page: 25,
        total: 0,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await new RealPartyDataSource().list("C-101", {
      is_active: false,
      per_page: 25,
      page: 1,
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "/api/v1/parties?is_active=false&per_page=25&page=1",
    );
  });

  it("serializes party sorting and uses role-specific delete endpoints", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: [],
          current_page: 1,
          last_page: 1,
          per_page: 25,
          total: 0,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const source = new RealPartyDataSource();

    await source.list("C-101", {
      type: "customer",
      sort: "latest",
      per_page: 25,
      page: 1,
    });
    await source.deleteCustomer("C-101", "customer/1");
    await source.deleteVendor("C-101", "vendor-1");

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "/api/v1/parties?type=customer&sort=latest&per_page=25&page=1",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/v1/customers/customer%2F1");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("DELETE");
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/v1/vendors/vendor-1");
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe("DELETE");
  });

  it("unwraps bare and wrapped party detail/create responses", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(jsonResponse(200, party))
      .mockResolvedValueOnce(jsonResponse(201, { data: party }));
    vi.stubGlobal("fetch", fetchMock);

    const source = new RealPartyDataSource();
    expect((await source.get("C-101", "party-1")).id).toBe("party-1");
    expect(
      (
        await source.create("C-101", {
          type: "customer",
          display_name: "ZZ-TEST Party",
        })
      ).display_name,
    ).toBe("ZZ-TEST Party");

    const createInit = fetchMock.mock.calls[1][1];
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/customers");
    expect(createInit?.method).toBe("POST");
    expect(createInit?.body).toBe(
      JSON.stringify({ type: "customer", display_name: "ZZ-TEST Party" }),
    );
    expect((createInit?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("uses the vendor resource for vendor detail, create, and update", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(jsonResponse(200, party))
      .mockResolvedValueOnce(jsonResponse(201, { data: party }))
      .mockResolvedValueOnce(jsonResponse(200, { data: party }));
    vi.stubGlobal("fetch", fetchMock);
    const source = new RealPartyDataSource();

    await source.get("C-101", "vendor-1", undefined, "vendor");
    await source.create("C-101", {
      type: "vendor",
      display_name: "ZZ-TEST Vendor",
    });
    await source.update("C-101", "vendor-1", {
      type: "vendor",
      display_name: "Updated vendor",
    });

    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
      "/api/v1/vendors/vendor-1",
      "/api/v1/vendors",
      "/api/v1/vendors/vendor-1",
    ]);
    expect(fetchMock.mock.calls.map((call) => call[1]?.method)).toEqual([
      undefined,
      "POST",
      "PATCH",
    ]);
  });

  it("uses the customer endpoint and parses Security Advance responses", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const advance = {
      id: 1,
      customer_id: 123,
      description: "Lease deposit",
      amount: "25000.00",
      from_date: "2026-12-01",
      till_date: "2027-11-30",
    };
    const customer = {
      ...party,
      id: 123,
      security_advance: advance,
    };
    const fetchMock = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(jsonResponse(201, { data: customer }))
      .mockResolvedValueOnce(jsonResponse(200, { data: customer }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: { ...customer, security_advance: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { data: customer }));
    vi.stubGlobal("fetch", fetchMock);
    const source = new RealPartyDataSource();
    const input = {
      description: "Lease deposit",
      amount: "25000.00",
      from_date: "2026-12-01",
      till_date: "2027-11-30",
    };

    const created = await source.create("C-101", {
      type: "customer",
      display_name: "ZZ-TEST Party",
      security_advance: input,
    });
    expect(created.id).toBe("123");
    expect(created.security_advance).toEqual({
      id: "1",
      customer_id: "123",
      ...input,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/customers");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      type: "customer",
      display_name: "ZZ-TEST Party",
      security_advance: input,
    });

    await source.update("C-101", "123", { security_advance: input });
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/v1/customers/123");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("PATCH");
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
      security_advance: input,
    });

    const deleted = await source.update("C-101", "123", {
      security_advance: null,
    });
    expect(deleted.security_advance).toBeNull();
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/v1/customers/123");
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe("PATCH");
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toEqual({
      security_advance: null,
    });

    const loaded = await source.get("C-101", "123", undefined, "customer");
    expect(loaded.security_advance).toEqual(created.security_advance);
    expect(fetchMock.mock.calls[3]?.[0]).toBe("/api/v1/customers/123");
  });

  it("supports PATCH and PUT updates and restore", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse(200, { data: party }));
    vi.stubGlobal("fetch", fetchMock);
    const source = new RealPartyDataSource();

    await source.update("C-101", "party-1", { display_name: "Updated" }, "PUT");
    await source.update(
      "C-101",
      "party-1",
      { display_name: "Updated" },
      "PATCH",
    );
    await source.restore("C-101", "party-1");

    expect(fetchMock.mock.calls.map((call) => call[1]?.method)).toEqual([
      "PUT",
      "PATCH",
      "PATCH",
    ]);
  });

  it("archives with DELETE and company/auth headers", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await new RealPartyDataSource().archive("C-101", "party-1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/parties/party-1");
    expect(init?.method).toBe("DELETE");
    expect((init?.headers as Headers).get("X-Company-ID")).toBe("C-101");
  });

  it("maps dotted 422 keys, 404, 409, and 429 Retry-After", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(422, {
          message: "Validation failed.",
          errors: {
            billing_address: {
              city: ["The city field is required."],
            },
            gstin: ["The GSTIN format is invalid."],
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(404, { message: "Party not found." }))
      .mockResolvedValueOnce(jsonResponse(409, { message: "Party conflict." }))
      .mockResolvedValueOnce(
        jsonResponse(
          429,
          { message: "Too many requests." },
          { "Retry-After": "37" },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const source = new RealPartyDataSource();

    await expect(
      source.create("C-101", {
        type: "customer",
        display_name: "ZZ-TEST",
      }),
    ).rejects.toMatchObject({
      status: 422,
      errors: {
        "billing_address.city": ["The city field is required."],
        gstin: ["The GSTIN format is invalid."],
      },
    });
    await expect(source.get("C-101", "missing")).rejects.toMatchObject({
      status: 404,
    });
    await expect(source.update("C-101", "party-1", {})).rejects.toMatchObject({
      status: 409,
    });
    await expect(source.restore("C-101", "party-1")).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 37,
    });
  });

  it("handles malformed, network, and abort responses", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response("<html>", {
            status: 200,
            headers: { "Content-Type": "text/html" },
          }),
        )
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockImplementationOnce(
          (_input: string | URL | Request, init?: RequestInit) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () =>
                reject(new DOMException("Aborted", "AbortError")),
              );
            }),
        ),
    );
    const source = new RealPartyDataSource();
    await expect(source.get("C-101", "party-1")).rejects.toBeInstanceOf(
      ApiError,
    );
    await expect(source.get("C-101", "party-1")).rejects.toMatchObject({
      kind: "network",
    });

    const controller = new AbortController();
    const pending = source.get("C-101", "party-1", controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: "aborted" });
  });

  it("loads real GST states and rejects malformed state shapes", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(
        jsonResponse(200, { data: [{ code: "27", name: "Maharashtra" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { data: "invalid" }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await getStates()).toEqual([{ code: "27", name: "Maharashtra" }]);
    await expect(getStates()).rejects.toMatchObject({
      kind: "contract",
    });
  });

  it("fetches public GST details and maps supported provider fields", async () => {
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse(200, {
        gstin: "27AAAAA0000A1Z5",
        cached: false,
        provider: {
          legal_name: "Example Legal Limited",
          trade_name: "Example Retail",
          address: {
            address_line1: "10 Market Road",
            city: "Mumbai",
            postal_code: "400001",
          },
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getGstDetails(" 27aaaaa0000a1z5 ")).resolves.toEqual({
      legalName: "Example Legal Limited",
      tradeName: "Example Retail",
      addressLine1: "10 Market Road",
      city: "Mumbai",
      postalCode: "400001",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/gst/fetch-details");
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      gstin: "27AAAAA0000A1Z5",
    });
    expect((init?.headers as Headers).get("Authorization")).toBeNull();
    expect((init?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("maps GSTN-style nested provider response fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(200, {
          gstin: "27AAAAA0000A1Z5",
          provider: {
            data: {
              taxpayerInfo: {
                lgnm: "Example Legal Limited",
                tradeNam: "Example Retail",
                pradr: {
                  addr: {
                    bno: "10",
                    st: "Market Road",
                    loc: "Fort",
                    dst: "Mumbai",
                    pncd: "400001",
                  },
                },
              },
            },
          },
        }),
      ),
    );

    await expect(getGstDetails("27AAAAA0000A1Z5")).resolves.toEqual({
      legalName: "Example Legal Limited",
      tradeName: "Example Retail",
      addressLine1: "10, Market Road, Fort",
      city: "Mumbai",
      postalCode: "400001",
    });
  });

  it("does not report success when the provider has no mappable registration details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(200, {
          gstin: "27AAAAA0000A1Z5",
          provider: { message: "Registration found" },
        }),
      ),
    );

    await expect(getGstDetails("27AAAAA0000A1Z5")).rejects.toMatchObject({
      kind: "contract",
      message:
        "GST registration was found, but the provider returned no details that can be filled automatically.",
    });
  });

  it("rejects GST details for a different GSTIN as a contract error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(200, {
          gstin: "29AAAAA0000A1Z5",
          provider: { legal_name: "Wrong Registration" },
        }),
      ),
    );

    await expect(getGstDetails("27AAAAA0000A1Z5")).rejects.toMatchObject({
      kind: "contract",
      status: 502,
    });
  });

  it("loads GST state options from the API even when party mocks are enabled", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    const fetchMock = vi.fn<
      (input: string | URL | Request, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse(200, {
        data: [{ code: "27", name: "Maharashtra" }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getGstStates()).resolves.toEqual([
      { code: "27", name: "Maharashtra" },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/gst/states");
  });

  it("rejects malformed party shapes with a contract error", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(200, { id: "party-1" })),
    );
    await expect(
      new RealPartyDataSource().get("C-101", "party-1"),
    ).rejects.toMatchObject({ kind: "contract", status: 502 });
  });

  it("loads a real list without optional filters and rejects malformed lists", async () => {
    sessionStorage.setItem("finance-crm:token", "fake-token");
    const fetchMock = vi
      .fn<
        (input: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: [],
          current_page: 1,
          last_page: 1,
          per_page: 25,
          total: 0,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { data: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const source = new RealPartyDataSource();
    expect((await source.list("C-101", { per_page: 25, page: 1 })).total).toBe(
      0,
    );
    await expect(
      source.list("C-101", { per_page: 25, page: 1 }),
    ).rejects.toMatchObject({ kind: "contract" });
  });

  it("loads states and exercises every mock list filter branch", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetPartyMockData();
    expect(mockStates.length).toBeGreaterThan(0);
    expect(await getStates()).toEqual(mockStates);

    const source = new MockPartyDataSource();
    const all = await source.list("C-101", { per_page: 25, page: 1 });
    expect(all.data.length).toBeGreaterThan(0);
    const q = await source.list("C-101", {
      q: "Acme",
      per_page: 25,
      page: 1,
    });
    expect(q.data[0]?.display_name).toBe("Acme Retail");
    const customers = await source.list("C-101", {
      type: "customer",
      is_active: true,
      per_page: 25,
      page: 999,
    });
    expect(customers.current_page).toBeGreaterThan(0);
  });

  it("covers remaining mock type and status combinations", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetPartyMockData();
    const source = new MockPartyDataSource();
    const vendor = await source.list("C-101", {
      type: "vendor",
      per_page: 25,
      page: 1,
    });
    expect(vendor.data.every((party) => party.type === "vendor")).toBe(true);
    const both = await source.list("C-101", {
      type: "both",
      is_active: false,
      per_page: 25,
      page: 1,
    });
    expect(both.data.every((party) => party.type === "both")).toBe(true);
  });

  it("sorts mock parties and applies role-specific deletion", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetPartyMockData();
    const source = new MockPartyDataSource();
    const newest = await source.list("C-101", {
      type: "customer",
      sort: "latest",
      per_page: 25,
      page: 1,
    });
    const oldest = await source.list("C-101", {
      type: "customer",
      sort: "oldest",
      per_page: 25,
      page: 1,
    });
    expect(newest.data[0]?.id).toBe("fake-party-64");
    expect(oldest.data[0]?.id).toBe("fake-party-1");

    await source.deleteCustomer("C-101", "fake-party-3");
    expect((await source.get("C-101", "fake-party-3")).type).toBe("vendor");
    await source.deleteVendor("C-101", "fake-party-2");
    expect((await source.get("C-101", "fake-party-2")).is_active).toBe(false);
  });

  it("keeps mock customer deletion across a datasource reload", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetPartyMockData();
    await new MockPartyDataSource().deleteCustomer("C-101", "fake-party-1");

    vi.resetModules();
    const { MockPartyDataSource: ReloadedMockPartyDataSource } =
      await import("../features/masters/partyMockDataSource");
    const reloaded = new ReloadedMockPartyDataSource();

    expect((await reloaded.get("C-101", "fake-party-1")).is_active).toBe(false);
  });

  it("creates, updates, archives, restores, and rejects missing mock parties", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetPartyMockData();
    const source = new MockPartyDataSource();
    const created = await source.create("C-101", {
      type: "vendor",
      display_name: "ZZ-TEST Mock",
    });
    expect(created.display_name).toBe("ZZ-TEST Mock");
    expect((await source.get("C-101", created.id)).display_name).toBe(
      "ZZ-TEST Mock",
    );
    expect(
      (
        await source.update("C-101", created.id, {
          display_name: "ZZ-TEST Updated",
        })
      ).display_name,
    ).toBe("ZZ-TEST Updated");
    await source.archive("C-101", created.id);
    expect((await source.get("C-101", created.id)).is_active).toBe(false);
    expect((await source.restore("C-101", created.id)).is_active).toBe(true);
    await expect(source.get("C-101", "missing")).rejects.toThrow("404");
    await expect(
      source.update("C-101", "missing", { display_name: "Missing" }),
    ).rejects.toThrow("404");
  });

  it("creates, updates and removes mock Security Advance records", async () => {
    vi.stubEnv("VITE_USE_MOCK_API", "true");
    resetPartyMockData();
    const source = new MockPartyDataSource();
    const input = {
      description: "Lease deposit",
      amount: "25000.00",
      from_date: "2026-12-01",
      till_date: "2027-11-30",
    };
    const created = await source.create("C-101", {
      type: "customer",
      display_name: "ZZ-TEST Customer",
      security_advance: input,
    });
    expect(created.security_advance).toMatchObject({
      customer_id: created.id,
      ...input,
    });

    const updated = await source.update("C-101", created.id, {
      security_advance: { ...input, description: "Updated deposit" },
    });
    expect(updated.security_advance).toMatchObject({
      id: created.security_advance?.id,
      customer_id: created.id,
      ...input,
      description: "Updated deposit",
    });
    expect(
      (
        await source.update("C-101", created.id, {
          security_advance: null,
        })
      ).security_advance,
    ).toBeNull();
  });
});
