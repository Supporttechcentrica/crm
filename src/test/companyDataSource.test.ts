import { afterEach, describe, expect, it, vi } from "vitest";
import { RealCompanyDataSource } from "../features/company/companyDataSource";

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("RealCompanyDataSource", () => {
  it("creates a company with a user-scoped request and validates the returned ID", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { id: 42 } }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    sessionStorage.setItem("finance-crm:token", "session-token");

    await expect(
      new RealCompanyDataSource().createCompany({
        legal_name: "New Company Ltd",
        trade_name: "New Company",
      }),
    ).resolves.toBe("42");

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(new URL(String(url), "https://frontend.example").pathname).toBe(
      "/api/v1/companies",
    );
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(
      JSON.stringify({
        legal_name: "New Company Ltd",
        trade_name: "New Company",
      }),
    );
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer session-token");
    expect(headers.has("X-Company-ID")).toBe(false);
  });

  it("rejects a malformed company creation response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ data: { legal_name: "Missing ID" } }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    sessionStorage.setItem("finance-crm:token", "session-token");

    await expect(
      new RealCompanyDataSource().createCompany({
        legal_name: "New Company Ltd",
      }),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
  });
});
