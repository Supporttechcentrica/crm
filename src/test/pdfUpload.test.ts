import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/api/httpClient";
import {
  downloadSavedDocument,
  listSavedDocuments,
  uploadGeneratedPdf,
} from "../features/sales/pdfUpload";

describe("generated PDF upload", () => {
  beforeEach(() => {
    sessionStorage.setItem("finance-crm:token", "test-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("sends only the PDF and document metadata as company-scoped multipart form data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { id: 7, email_sent: false } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const pdf = new Blob(["pdf bytes"], { type: "application/pdf" });

    await expect(
      uploadGeneratedPdf("C-7", pdf, "invoice.pdf", "invoice", "INV-4"),
    ).resolves.toEqual({ id: "7", emailSent: false });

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
    expect(form.has("email")).toBe(false);
    expect(form.get("file")).toMatchObject({
      name: "invoice.pdf",
      type: "application/pdf",
    });
  });

  it("rejects malformed success payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ data: { id: "x" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(
      uploadGeneratedPdf(
        "C-7",
        new Blob(["pdf bytes"], { type: "application/pdf" }),
        "receipt.pdf",
        "receipt",
        "R-2",
      ),
    ).rejects.toMatchObject({
      kind: "contract",
      message: "The server returned a malformed PDF upload response.",
    });
  });

  it("reports when the backend sent the uploaded PDF by email", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ data: { id: "saved-2", email_sent: true } }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(
      uploadGeneratedPdf(
        "C-7",
        new Blob(["pdf bytes"], { type: "application/pdf" }),
        "invoice.pdf",
        "invoice",
        "INV-4",
      ),
    ).resolves.toEqual({ id: "saved-2", emailSent: true });
  });

  it("sends an optional fallback recipient with the uploaded PDF", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ data: { id: "saved-3", email_sent: true } }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await uploadGeneratedPdf(
      "C-7",
      new Blob(["pdf bytes"], { type: "application/pdf" }),
      "invoice.pdf",
      "invoice",
      "INV-4",
      "  fallback@example.com ",
    );

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.body as FormData).get("email")).toBe("fallback@example.com");
  });

  it.each([
    ["invoice", "/api/v1/invoices/INV-4/documents"],
    ["purchase_invoice", "/api/v1/purchases/documents/PI-2/documents"],
    ["receipt", "/api/v1/payments/R-2/documents"],
    ["journal_voucher", "/api/v1/journals/JV-3/documents"],
  ] as const)("lists PDF files for %s", async (documentType, path) => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { id: 5, file_name: "stored.pdf", mime_type: "application/pdf" },
            { id: 6, file_name: "photo.png", mime_type: "image/png" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const documentId =
      documentType === "invoice"
        ? "INV-4"
        : documentType === "purchase_invoice"
          ? "PI-2"
          : documentType === "receipt"
            ? "R-2"
            : "JV-3";

    await expect(
      listSavedDocuments("C-7", documentType, documentId),
    ).resolves.toMatchObject([{ id: "5", file_name: "stored.pdf" }]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(path);
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
  });

  it("downloads a saved PDF using its document id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("stored pdf", {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      downloadSavedDocument("C-7", "saved-1"),
    ).resolves.toMatchObject({ type: "application/pdf" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/documents/saved-1/download");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
    expect(new Headers(init.headers).get("X-Company-ID")).toBe("C-7");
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
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
