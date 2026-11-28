import { afterEach, describe, expect, it, vi } from "vitest";
import { RealCompanySettingsDataSource } from "../features/admin/companySettingsDataSource";

function response(status: number, payload?: unknown) {
  return new Response(payload === undefined ? null : JSON.stringify(payload), {
    status,
    headers:
      payload === undefined ? {} : { "Content-Type": "application/json" },
  });
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn<
    (input: string | URL | Request, init?: RequestInit) => Promise<Response>
  >(async () => responses.shift()!);
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.setItem("finance-crm:token", "session-token");
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("RealCompanySettingsDataSource", () => {
  it("loads the company profile and seller logo with company-scoped requests", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: { id: 12, legal_name: "Example Pvt Ltd", trade_name: "Example" },
      }),
      response(200, {
        data: {
          logo_data_uri: "data:image/png;base64,bG9nbw==",
          upi_qr_code_data_uri: "data:image/png;base64,cXI=",
          signature_data_uri: "data:image/png;base64,c2ln",
          powered_by_logo_data_uri: "data:image/png;base64,cG93ZXJlZA==",
          logo_path: "companies/12/logo.png",
          upi_qr_code_path: "companies/12/upi-qr.png",
          signature_stamp_path: "companies/12/signature.png",
          upi_id: "business@upi",
          bank_name: "Example Bank",
          account_holder: "Example Private Limited",
          account_number: "001234567890",
          ifsc: "EXAM0000001",
          branch: "Raipur",
        },
      }),
    );
    const source = new RealCompanySettingsDataSource();

    await expect(source.getProfile("company-12")).resolves.toMatchObject({
      legal_name: "Example Pvt Ltd",
      trade_name: "Example",
    });
    await expect(source.getSellerSettings("company-12")).resolves.toEqual({
      logo_data_uri: "data:image/png;base64,bG9nbw==",
      upi_qr_code_data_uri: "data:image/png;base64,cXI=",
      signature_data_uri: "data:image/png;base64,c2ln",
      powered_by_logo_data_uri: "data:image/png;base64,cG93ZXJlZA==",
      logo_path: "companies/12/logo.png",
      upi_qr_code_path: "companies/12/upi-qr.png",
      signature_stamp_path: "companies/12/signature.png",
      upi_id: "business@upi",
      bank_name: "Example Bank",
      account_holder: "Example Private Limited",
      account_number: "001234567890",
      ifsc: "EXAM0000001",
      branch: "Raipur",
    });

    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toMatch(/\/api\/v1\/company/);
      const headers = init?.headers as Headers;
      expect(headers.get("Authorization")).toBe("Bearer session-token");
      expect(headers.get("X-Company-ID")).toBe("company-12");
    }
  });

  it("patches business details and seller branding through their real endpoints", async () => {
    const fetchMock = stubFetch(
      response(204),
      response(200, {
        data: {
          logo_path: "companies/12/logo.png",
          upi_qr_code_path: "companies/12/upi-qr.png",
          signature_stamp_path: "companies/12/signature.png",
          logo_data_uri: "data:image/png;base64,bG9nbw==",
        },
      }),
    );
    const source = new RealCompanySettingsDataSource();

    await source.updateProfile("company-12", {
      legal_name: "Updated Pvt Ltd",
      trade_name: "Updated",
      address: "12 Example Road",
    });
    await expect(
      source.updateSellerSettings("company-12", {
        logo_path: "companies/12/logo.png",
        upi_qr_code_path: "companies/12/upi-qr.png",
        signature_stamp_path: "companies/12/signature.png",
      }),
    ).resolves.toMatchObject({
      logo_data_uri: "data:image/png;base64,bG9nbw==",
      logo_path: "companies/12/logo.png",
    });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/company");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        legal_name: "Updated Pvt Ltd",
        trade_name: "Updated",
        address: "12 Example Road",
      }),
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "/api/v1/company/seller-settings",
    );
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        logo_path: "companies/12/logo.png",
        upi_qr_code_path: "companies/12/upi-qr.png",
        signature_stamp_path: "companies/12/signature.png",
      }),
    );
  });

  it("rejects malformed company profiles instead of showing empty defaults", async () => {
    stubFetch(
      response(200, { data: { id: 12, trade_name: "Missing legal name" } }),
    );
    await expect(
      new RealCompanySettingsDataSource().getProfile("company-12"),
    ).rejects.toMatchObject({ status: 502, kind: "contract" });
  });

  it("patches bank and UPI details through seller settings", async () => {
    const fetchMock = stubFetch(
      response(200, { data: { upi_id: "business@upi" } }),
    );
    const source = new RealCompanySettingsDataSource();

    await source.updateSellerSettings("company-12", {
      upi_id: "business@upi",
      bank_name: "Example Bank",
      account_holder: "Example Private Limited",
      account_number: "001234567890",
      ifsc: "EXAM0000001",
      branch: "Raipur",
    });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/v1/company/seller-settings",
    );
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        upi_id: "business@upi",
        bank_name: "Example Bank",
        account_holder: "Example Private Limited",
        account_number: "001234567890",
        ifsc: "EXAM0000001",
        branch: "Raipur",
      }),
    );
  });

  it("uploads a seller image with authenticated company-scoped multipart data", async () => {
    const fetchMock = stubFetch(
      response(200, {
        data: {
          logo_path: "companies/12/logo.webp",
          logo_data_uri: "data:image/webp;base64,bG9nbw==",
        },
      }),
    );
    const image = new File(["logo"], "logo.webp", { type: "image/webp" });

    await expect(
      new RealCompanySettingsDataSource().uploadSellerImage(
        "company-12",
        "logo",
        image,
      ),
    ).resolves.toMatchObject({
      logo_path: "companies/12/logo.webp",
      logo_data_uri: "data:image/webp;base64,bG9nbw==",
    });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/v1/company/seller-settings/images");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer session-token");
    expect(headers.get("X-Company-ID")).toBe("company-12");
    expect(headers.has("Content-Type")).toBe(false);
    const body = init?.body as FormData;
    expect(body.get("image_type")).toBe("logo");
    expect(body.get("image")).toBe(image);
  });
});
