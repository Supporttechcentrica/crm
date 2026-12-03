import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import { uploadGeneratedPdf } from "../features/sales/pdfUpload";

describe("generated PDF upload", () => {
  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("sends the generated PDF and document metadata as company-scoped multipart form data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { uploaded: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const pdf = new Blob(["pdf bytes"], { type: "application/pdf" });

    await uploadGeneratedPdf(
      "C-7",
      pdf,
      "invoice.pdf",
      "invoice",
      "INV-4",
      "buyer@example.test",
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    const form = init.body as FormData;
    expect(url).toBe("/api/v1/documents/pdf-upload");
    expect(init.method).toBe("POST");
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("X-Company-ID")).toBe("C-7");
    expect(headers.get("Content-Type")).toBeNull();
    expect(form.get("document_type")).toBe("invoice");
    expect(form.get("document_id")).toBe("INV-4");
    expect(form.get("email")).toBe("buyer@example.test");
    expect(form.get("file")).toMatchObject({
      name: "invoice.pdf",
      type: "application/pdf",
    });
  });

  it("does not submit when the party has no saved email", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      uploadGeneratedPdf(
        "C-7",
        new Blob(["pdf bytes"], { type: "application/pdf" }),
        "receipt.pdf",
        "receipt",
        "R-2",
        null,
      ),
    ).rejects.toThrow("no saved party email address");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces API failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: "Upload rejected" }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(
      uploadGeneratedPdf(
        "C-7",
        new Blob(["pdf bytes"], { type: "application/pdf" }),
        "journal-voucher.pdf",
        "journal_voucher",
        "JV-3",
        "buyer@example.test",
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
