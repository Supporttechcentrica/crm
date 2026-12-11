import QRCode from "qrcode";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildReceiptPdfHtml,
  buildFrontendDocumentPdfHtml,
  buildJournalVoucherPdfHtml,
  generateFrontendPdfBlob,
  pdfFilename,
  printFrontendDocument,
} from "../features/sales/frontendPdf";

const pdfOutput = vi.hoisted(() => vi.fn());
const pdfConfig = vi.hoisted(() => vi.fn());
const pdfSource = vi.hoisted(() => vi.fn());
const pdfStylesDuringGeneration = vi.hoisted(() => vi.fn());
vi.mock("html2pdf.js", () => ({
  default: () => ({
    set: (config: unknown) => {
      pdfConfig(config);
      return {
        from: (source: HTMLElement) => {
          pdfSource(source);
          pdfStylesDuringGeneration(
            Array.from(document.head.querySelectorAll("style"))
              .map((style) => style.textContent)
              .join("\n"),
          );
          return { outputPdf: pdfOutput };
        },
      };
    },
  }),
}));

const invoice = {
  document: {
    document_type: "tax_invoice",
    copy_label: "ORIGINAL FOR RECIPIENT",
    document_number: "INV-1TC/2026-27/065",
    document_date: "2026-06-05",
    due_date: "2026-06-15",
  },
  seller: {
    company_name: "TECHCENTRICA INDIA PRIVATE LIMITED",
    gstin: "22AAACT0001A1Z5",
    address_line1: "A-197, Sector-63",
    city: "Gautam Buddha Nagar",
    state_code: "09",
  },
  customer: {
    customer_name: "Gitanjali Enterprises",
    billing_address: {
      address_line1: "12 Business Street",
      city: "Raipur",
      state_code: "22",
      state_name: "CHHATTISGARH",
      pincode: "492001",
    },
    shipping_address: {
      address_line1: "Warehouse Street",
      city: "Raipur",
      state_code: "22",
      state_name: "CHHATTISGARH",
      pincode: "492001",
    },
    place_of_supply: {
      state_code: "22",
      state_name: "CHHATTISGARH",
      display: "22-CHHATTISGARH",
    },
  },
  items: [
    {
      serial_number: 1,
      item_name: "Monthly Retainer",
      sac_code: "998313",
      description: "June 2026",
      rate: "16500.00",
      quantity: "1.000",
      taxable_value: "13983.05",
      tax_amount: "2516.95",
      tax_rate: "18.00",
      amount: "16500.00",
      sku: "DO-NOT-PRINT",
      discount: "0.00",
    },
  ],
  totals: {
    taxable_amount: "13983.05",
    tax_type: "IGST",
    tax_rate: "18.00",
    tax_amount: "2516.95",
    total: "16500.00",
    total_in_words: "DO-NOT-USE-SERVER-SUPPLIED-AMOUNT-WORDS",
  },
  payment_status: {
    status: "PAID",
    amount_paid: "16500.00",
    payment_mode: "UPI",
    paid_on: "2026-06-05",
    balance_due: "0.00",
  },
  payment_details: {
    upi_id: "techcentrica@upi",
    upi_qr_amount: "16500.00",
    upi_qr_invoice_number: "INV-1TC/2026-27/065",
    bank_name: "Example Bank",
  },
  signature: {
    authorized_signatory: "Authorized Signatory",
  },
  footer: {
    page_text: "Page X / Y • This is a digitally signed document.",
  },
};

describe("frontend GST document PDFs", () => {
  it("uses document numbers as safe PDF filenames", () => {
    expect(pdfFilename("INV-1TC/2026-27/065", "invoice")).toBe(
      "INV-1TC_2026-27_065.pdf",
    );
    expect(pdfFilename("INV\u0000/2026-27", "invoice")).toBe(
      "INV__2026-27.pdf",
    );
    expect(pdfFilename("  ", "receipt")).toBe("receipt.pdf");
  });

  it("renders parsed markup with scoped styles and page margins", async () => {
    pdfOutput.mockResolvedValueOnce(
      new Blob(["pdf"], { type: "application/pdf" }),
    );
    pdfConfig.mockClear();
    pdfSource.mockClear();
    pdfStylesDuringGeneration.mockClear();
    const html = `<html><head><style>
      @page { size: A4; margin: 15mm 15mm 20mm; }
      body { margin: 0; }
      .paid-stamp { width: 48px; height: 48px; }
    </style></head><body><svg class="paid-stamp"></svg></body></html>`;

    await expect(generateFrontendPdfBlob(html)).resolves.toMatchObject({
      type: "application/pdf",
      size: 3,
    });

    const source = pdfSource.mock.calls[0]?.[0] as HTMLElement;
    expect(source.querySelector("svg.paid-stamp")).not.toBeNull();
    expect(source.querySelector("html, head, body")).toBeNull();
    expect(pdfConfig).toHaveBeenCalledWith(
      expect.objectContaining({ margin: [15, 15, 20, 15] }),
    );
    expect(pdfStylesDuringGeneration).toHaveBeenCalledWith(
      expect.stringContaining(`#${source.id} .paid-stamp`),
    );
  });

  it("returns the generated PDF blob and rejects an empty result", async () => {
    pdfOutput.mockResolvedValueOnce(
      new Blob(["pdf"], { type: "application/pdf" }),
    );
    await expect(
      generateFrontendPdfBlob("<html></html>"),
    ).resolves.toMatchObject({ type: "application/pdf", size: 3 });
    pdfOutput.mockResolvedValueOnce(new Blob());
    await expect(generateFrontendPdfBlob("<html></html>")).rejects.toThrow(
      "The generated PDF is empty.",
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("receipt PDF", () => {
    it("prints receipt allocations, company details, and reconciled totals", () => {
      const html = buildReceiptPdfHtml(
        {
          payment: {
            id: "receipt-1",
            number: "RC-001",
            payment_date: "2026-12-01",
            party_id: "party-1",
            party: {
              display_name: "Example Customer",
              legal_name: "Example Customer LLP",
              gstin: "22ABCDE1234F1Z5",
              email: "accounts@example.test",
              phone: "+91 98765 43210",
              state_code: "MH",
              addresses: [
                {
                  type: "billing",
                  address_line1: "12 Billing Street",
                  address_line2: "Suite 4",
                  city: "Mumbai",
                  state_code: "MH",
                  postal_code: "400001",
                  country: "India",
                },
                {
                  type: "shipping",
                  address_line1: "8 Warehouse Road",
                  city: "Pune",
                  state_code: "MH",
                  postal_code: "411001",
                  country: "India",
                },
              ],
            },
            payment_method: "bank_transfer",
            reference: "<unsafe>",
            amount: "18000.00",
            allocated_amount: "15000.00",
            unallocated_amount: "3000.00",
            status: "posted",
            allocations: [
              {
                invoice_id: "invoice-1",
                invoice_number: "INV-001",
                amount: "15000.00",
              },
            ],
          },
        },
        {
          legal_name: "Example Company Private Limited",
          trade_name: "Example Company",
          address: "12 Finance Street",
          state_code: "MH",
          postal_code: "400001",
          gstin: "22ABCDE1234F1Z5",
          pan: "ABCDE1234F",
          company_code: "EX-01",
          email: "accounts@example.test",
          phone: "+91 22 1234 5678",
          website: "www.example.test",
        },
        "company-1",
      );

      expect(html).toContain("PAYMENT RECEIPT");
      expect(html).toContain("RC-001");
      expect(html).toContain("Example Company Private Limited");
      expect(html).toContain("Trading as Example Company");
      expect(html).toContain("12 Finance Street");
      expect(html).toContain("MH 400001");
      expect(html).toContain("22ABCDE1234F1Z5");
      expect(html).toContain("ABCDE1234F");
      expect(html).toContain("EX-01");
      expect(html).toContain("accounts@example.test");
      expect(html).toContain("+91 22 1234 5678");
      expect(html).toContain("www.example.test");
      expect(html).toContain('aria-label="Paid stamp"');
      expect(html).toContain(">PAID</text>");
      const metaHeading = html.match(
        /<div class="meta-heading">([\s\S]*?)<\/div>/,
      )?.[1];
      expect(metaHeading).not.toContain('class="paid-stamp"');
      expect(html).toMatch(
        /<div class="total-row grand"><span>Amount received<\/span><strong>₹ 18,000\.00<svg class="paid-stamp"/,
      );
      expect(html).toContain(
        'Powered by <img class="powered-logo" src="/centrica-one-logo.png" alt="Centrica One">',
      );
      expect(html).toContain("Example Customer");
      expect(html).toContain("Example Customer LLP");
      expect(html).toContain("accounts@example.test");
      expect(html).toContain("+91 98765 43210");
      expect(html).toContain("22ABCDE1234F1Z5");
      expect(html).toContain("12 Billing Street");
      expect(html).toContain("Suite 4");
      expect(html).toContain("8 Warehouse Road");
      expect(html).toContain("India");
      expect(html).toContain("INV-001");
      expect(html).toContain("₹ 15,000.00");
      expect(html).toContain("₹ 18,000.00");
      expect(html).toContain("₹ 3,000.00");
      expect(html).toContain("&lt;unsafe&gt;");
      expect(html).not.toContain("do not reconcile");
    });

    it("clearly labels an advance-only receipt and unavailable amount", () => {
      const html = buildReceiptPdfHtml(
        {
          payment: {
            id: "receipt-2",
            payment_date: "2026-12-01",
            amount: "500.00",
            allocated_amount: "0.00",
            unallocated_amount: "500.00",
            allocations: [],
          },
        },
        {},
        "company-1",
      );

      expect(html).toContain(
        "No invoices allocated; receipt held as customer advance.",
      );
      expect(html).toContain("₹ 500.00");
      expect(html).toContain("Receipt receipt-2");
      expect(html).not.toContain('aria-label="Paid stamp"');
    });
  });

  it("renders GST invoice data and a local payment QR without excluded line fields", async () => {
    const qrToString = vi.spyOn(QRCode, "toString");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(["logo"], { type: "image/webp" }),
      }),
    );
    const html = await buildFrontendDocumentPdfHtml(
      invoice,
      {
        data: {
          seller_settings: {
            name: "TECHCENTRICA INDIA PRIVATE LIMITED",
            trade_name: "Techcentrica Retail",
            website: "www.example.com",
            default_terms: "Full terms from seller settings.",
            logo_data_uri: "data:image/webp;base64,bG9nbw==",
            signature_data_uri: "data:image/png;base64,c2lnbmF0dXJl",
          },
        },
      },
      "C-1",
    );

    expect(html).toContain("TAX INVOICE");
    expect(html).toContain("<title>INV-1TC_2026-27_065</title>");
    expect(html).toContain("ORIGINAL FOR RECIPIENT");
    expect(html).toContain("22-CHHATTISGARH");
    expect(html).toContain("IGST 18.0%");
    expect(html).toContain('<td class="num">2,516.95</td>');
    expect(html).not.toContain("2,516.95 (18%)");
    expect(html).toContain("INR Sixteen Thousand, Five Hundred Rupees Only.");
    expect(html).not.toContain("DO-NOT-USE-SERVER-SUPPLIED-AMOUNT-WORDS");
    expect(html).toContain("<svg");
    expect(qrToString).toHaveBeenCalledWith(
      expect.stringContaining("pa=techcentrica@upi"),
      expect.objectContaining({ type: "svg" }),
    );
    expect(qrToString.mock.calls[0]?.[0]).toContain(
      "tn=INV-1TC%2F2026-27%2F065",
    );
    expect(qrToString.mock.calls[0]?.[0]).toContain(
      "pn=TECHCENTRICA%20INDIA%20PRIVATE%20LIMITED",
    );
    expect(html).toContain('src="data:image/webp;base64,bG9nbw=="');
    expect(html).toContain(
      '<img class="sig" src="data:image/png;base64,c2lnbmF0dXJl" alt="Authorized Signatory">',
    );
    expect(html).not.toContain("/storage/signatures/");
    expect(html).toContain("Full terms from seller settings.");
    expect(html).toContain('class="inv-watermark"');
    expect(html).toMatch(/class="inv-watermark"[^>]*>CENTRICA ONE<\/div>/);
    const watermarkFontSize = Number(
      /class="inv-watermark" style="font-size:([\d.]+)px"/.exec(html)?.[1],
    );
    expect(watermarkFontSize).toBeGreaterThan(115);
    expect(html).toContain("white-space: nowrap; font-weight: 900;");
    expect(html).toContain("font: 600 13px/18px var(--inv-font)");
    expect(html).toContain("margin-top: 6.7px");
    expect(html).toContain("left: 95px");
    expect(html).toContain("border-top: 1.33px solid var(--red)");
    expect(html).toContain('Page <span class="page-count"></span>');
    expect(html).toContain('content: counter(page) " / " counter(pages)');
    expect(html).toContain(
      '<div class="disclaimer">This is a computer generated document and requires no signature.</div>',
    );
    expect(html).toMatch(
      /<a href="https:\/\/www\.example\.com">[^<]+<\/a><\/div>\s*<div class="disclaimer">/,
    );
    expect(html).not.toContain("DO-NOT-PRINT");
    expect(html).not.toContain("Discount");
    expect(html).not.toContain("GSTIN: ");
  });

  it("includes the server TDS amount in invoice totals only when it is present", async () => {
    const html = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        totals: {
          ...invoice.totals,
          taxable_amount: "500000.00",
          tds_amount: "5000.00",
          total: "495000.00",
        },
      },
      {},
      "C-1",
    );
    const withoutTds = await buildFrontendDocumentPdfHtml(invoice, {}, "C-1");
    const withZeroTds = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        totals: { ...invoice.totals, tds_amount: "0.00" },
      },
      {},
      "C-1",
    );

    expect(html).toMatch(
      /<span class="lbl">TDS<\/span><span class="val">₹5,000\.00<\/span>/,
    );
    expect(html).toMatch(
      /<span class="lbl">Total<\/span><span class="val">₹4,95,000\.00<\/span>/,
    );
    expect(withoutTds).not.toContain('<span class="lbl">TDS</span>');
    expect(withZeroTds).not.toContain('<span class="lbl">TDS</span>');
  });

  it("includes the server TCS amount in invoice totals only when it is present", async () => {
    const html = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        totals: {
          ...invoice.totals,
          taxable_amount: "100000.00",
          tds_amount: "0.00",
          tcs_amount: "20000.00",
          total: "138000.00",
        },
      },
      {},
      "C-1",
    );
    const withoutTcs = await buildFrontendDocumentPdfHtml(invoice, {}, "C-1");

    expect(html).toMatch(
      /<span class="lbl">TCS<\/span><span class="val">₹20,000\.00<\/span>/,
    );
    expect(html).toMatch(
      /<span class="lbl">Total<\/span><span class="val">₹1,38,000\.00<\/span>/,
    );
    expect(html).not.toContain('<span class="lbl">TDS</span>');
    expect(withoutTcs).not.toContain('<span class="lbl">TCS</span>');
  });

  it("shows a discount percentage column when a line has a discount", async () => {
    const html = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        items: invoice.items.map((item) => ({
          ...item,
          discount_percent: "10.00",
        })),
      },
      {},
      "C-1",
    );

    expect(html).toContain(">Discount %</th>");
    expect(html).toContain('<td class="num">10%</td>');
  });

  it.each([
    [
      "tax_invoice",
      "duplicate",
      "ORIGINAL FOR RECIPIENT",
      "DUPLICATE FOR TRANSPORTER",
    ],
    [
      "sales_quote",
      "triplicate",
      "ORIGINAL FOR RECIPIENT",
      "TRIPLICATE FOR SUPPLIER",
    ],
    [
      "sales_quote",
      "original",
      "TRIPLICATE FOR SUPPLIER",
      "ORIGINAL FOR RECIPIENT",
    ],
  ])(
    "uses the selected %s copy type instead of a stale copy label",
    async (documentType, copyType, staleLabel, selectedLabel) => {
      const html = await buildFrontendDocumentPdfHtml(
        {
          ...invoice,
          document: {
            ...invoice.document,
            document_type: documentType,
            copy_type: copyType,
            copy_label: staleLabel,
          },
        },
        {},
        "C-1",
      );

      expect(html).toContain(selectedLabel);
      expect(html).not.toContain(staleLabel);
    },
  );

  it("uses the configured UPI QR data URI when available", async () => {
    const qrToString = vi.spyOn(QRCode, "toString");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(["qr"], { type: "image/png" }),
      }),
    );
    const html = await buildFrontendDocumentPdfHtml(
      invoice,
      {
        data: {
          seller_settings: {
            upi_qr_code_data_uri: "data:image/png;base64,cXI=",
          },
        },
      },
      "C-1",
    );

    expect(html).toContain(
      '<img src="data:image/png;base64,cXI=" alt="UPI payment QR code">',
    );
    expect(qrToString).not.toHaveBeenCalled();
  });

  it("uses company image data URIs instead of legacy storage paths", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const logo = "data:image/webp;base64,bG9nbw==";
    const qr = "data:image/jpeg;base64,cXI=";
    const poweredByLogo = "data:image/png;base64,cG93ZXJlZA==";
    const html = await buildFrontendDocumentPdfHtml(
      invoice,
      {
        data: {
          seller_settings: {
            logo_data_uri: logo,
            logo_path: "/storage/legacy-logo.webp",
            upi_qr_code_data_uri: qr,
            upi_qr_code_path: "/storage/legacy-qr.png",
            powered_by_logo_data_uri: poweredByLogo,
            powered_by_logo_path: "/storage/legacy-powered-by.png",
          },
        },
      },
      "C-1",
    );

    expect(html).toContain(`src="${logo}"`);
    expect(html).toContain(`src="${qr}"`);
    expect(html).toContain(`src="${poweredByLogo}"`);
    expect(html).not.toContain("legacy-logo.webp");
    expect(html).not.toContain("legacy-qr.png");
    expect(html).not.toContain("legacy-powered-by.png");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("preserves logo and QR data URI values", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const logo = "data:image/png;base64,bG9nbw==";
    const qr = "data:image/jpeg;base64,L3FUcg==";
    const html = await buildFrontendDocumentPdfHtml(
      invoice,
      {
        data: {
          seller_settings: {
            logo_data_uri: logo,
            upi_qr_code_data_uri: qr,
          },
        },
      },
      "C-1",
    );

    expect(html).toContain(`src="${logo}"`);
    expect(html).toContain(`src="${qr}"`);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not use legacy logo or QR paths without data URI values", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const html = await buildFrontendDocumentPdfHtml(
      invoice,
      {
        data: {
          seller_settings: {
            logo_path: "/storage/company/logo.png",
            upi_qr_code_path: "/storage/company/upi-qr.png",
          },
        },
      },
      "C-1",
    );

    expect(html).not.toContain("/storage/company/logo.png");
    expect(html).not.toContain("/storage/company/upi-qr.png");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("hides payment data for quotations and marks proformas as non-tax invoices", async () => {
    const quote = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        document: {
          ...invoice.document,
          document_type: "quote",
          valid_until: "2026-06-30",
        },
      },
      {},
      "C-1",
    );
    expect(quote).toContain("QUOTATION");
    expect(quote).toContain('<div class="inv-page tax-invoice">');
    expect(quote).toContain('<tbody class="inv-item-group">');
    expect(quote).toContain("Valid Until");
    expect(quote).not.toContain("Payment status");
    expect(quote).not.toContain("upi://pay?");

    const proforma = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        document: {
          ...invoice.document,
          document_type: "proforma",
        },
      },
      {},
      "C-1",
    );
    expect(proforma).toContain("PROFORMA INVOICE");
    expect(proforma).toContain('<div class="inv-page tax-invoice">');
    expect(proforma).toContain('<tbody class="inv-item-group">');
    expect(proforma).toContain("This is not a tax invoice");
    expect(proforma).not.toContain("Payment status");
    expect(proforma).not.toContain("upi://pay?");
  });

  it("does not repeat quotation notes when the draft contains the seller default", async () => {
    const note =
      "We declare that this invoice shows the actual price of the goods described and that all particular are true and correct.";
    const quote = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        document: {
          ...invoice.document,
          document_type: "quote",
          notes: note,
        },
        seller: {
          ...invoice.seller,
          default_notes: note,
        },
      },
      { data: { seller_settings: { default_notes: note } } },
      "C-1",
    );

    expect(quote.split(note)).toHaveLength(2);
  });

  it("shows separate intra-state GST amounts and rates", async () => {
    const html = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        items: [
          {
            ...invoice.items[0],
            cgst_amount: "1258.47",
            sgst_amount: "1258.48",
            cgst_rate: "9.00",
            sgst_rate: "9.00",
          },
        ],
        totals: {
          ...invoice.totals,
          tax_type: "CGST_SGST",
          cgst_amount: "1258.47",
          sgst_amount: "1258.48",
          igst_amount: null,
        },
      },
      {},
      "C-1",
    );

    expect(html).toContain("CGST 9.0%");
    expect(html).toContain("SGST 9.0%");
    expect(html).toContain("₹1,258.47");
    expect(html).toContain("₹1,258.48");
  });

  it("groups mixed tax rates and prints only fully paid invoices as paid", async () => {
    const mixedRates = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        items: [
          {
            ...invoice.items[0],
            cgst_rate: "2.50",
            sgst_rate: "2.50",
            cgst_amount: "100.00",
            sgst_amount: "100.00",
            tax_rate: "5.00",
          },
          {
            ...invoice.items[0],
            serial_number: 2,
            item_name: "Consulting",
            cgst_rate: "9.00",
            sgst_rate: "9.00",
            cgst_amount: "200.00",
            sgst_amount: "200.00",
            tax_rate: "18.00",
          },
        ],
      },
      {},
      "C-1",
    );
    expect(mixedRates).toContain("CGST 2.5%");
    expect(mixedRates).toContain("SGST 2.5%");
    expect(mixedRates).toContain("CGST 9.0%");
    expect(mixedRates).toContain("SGST 9.0%");

    const partiallyPaid = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        payment_status: {
          ...invoice.payment_status,
          amount_paid: "5000.00",
          balance_due: "11500.00",
        },
      },
      {},
      "C-1",
    );
    expect(partiallyPaid).not.toContain("Amount Paid");
    expect(partiallyPaid).not.toContain("Paid via UPI");
    expect(partiallyPaid).not.toContain("Balance Due");
  });

  it("omits unpaid status, computes missing balance, and prints non-zero round off", async () => {
    const unpaid = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        payment_status: {
          ...invoice.payment_status,
          amount_paid: "0.00",
          balance_due: "16500.00",
        },
        totals: { ...invoice.totals, round_off: "0.00" },
      },
      {},
      "C-1",
    );
    expect(unpaid).not.toContain("Amount Paid");
    expect(unpaid).not.toContain("Paid via UPI");
    expect(unpaid).not.toContain("Balance Due");
    expect(unpaid).not.toContain("Round Off");

    const paidWithoutBalance = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        payment_status: {
          ...invoice.payment_status,
          balance_due: undefined,
        },
        totals: { ...invoice.totals, round_off: "0.05" },
      },
      {},
      "C-1",
    );
    expect(paidWithoutBalance).toContain("Amount Paid");
    expect(paidWithoutBalance).toContain("Round Off");
    expect(paidWithoutBalance).toContain("₹0.05");
  });

  it("keeps long item descriptions readable across 30-plus lines", async () => {
    const manyItems = Array.from({ length: 31 }, (_, index) => ({
      ...invoice.items[0],
      serial_number: index + 1,
      item_name:
        index === 0
          ? "Long consulting service name that wraps over multiple lines"
          : `Service ${index + 1}`,
      quantity: index === 0 ? "1.500" : "1.000",
    }));
    const html = await buildFrontendDocumentPdfHtml(
      { ...invoice, items: manyItems },
      {},
      "C-1",
    );

    expect(html.match(/<td class="num idx">/g)).toHaveLength(31);
    expect(html).toContain(
      "Long consulting service name that wraps over multiple lines",
    );
    expect(html).toContain('<td class="num">1.5</td>');
    expect(html).toContain(".inv-table thead { display: table-header-group; }");
    expect(html).toContain(".inv-table tbody tr { break-inside: avoid; }");
  });

  it("rejects tax invoices missing required seller or customer data", async () => {
    await expect(
      buildFrontendDocumentPdfHtml(
        {
          ...invoice,
          seller: { company_name: "Example" },
          customer: { customer_name: "Customer" },
        },
        {},
        "C-1",
      ),
    ).rejects.toThrow(
      "Missing required fields: seller.address, seller.gstin, customer.billing_address, document.place_of_supply",
    );
  });

  it("labels draft tax invoice previews without a number but still requires a due date", async () => {
    const html = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        document: {
          ...invoice.document,
          document_number: null,
          preview_only: true,
        },
      },
      {},
      "C-1",
    );

    expect(html).toContain("DRAFT PREVIEW - NOT AN ISSUED TAX INVOICE");
    expect(html).toContain("DRAFT PREVIEW");
    await expect(
      buildFrontendDocumentPdfHtml(
        {
          ...invoice,
          document: {
            ...invoice.document,
            document_number: null,
            due_date: null,
            preview_only: true,
          },
        },
        {},
        "C-1",
      ),
    ).rejects.toThrow("Missing required fields: document.due_date");
  });

  it("preserves configured seller values when the invoice snapshot has nulls", async () => {
    const html = await buildFrontendDocumentPdfHtml(
      {
        ...invoice,
        seller: {
          ...invoice.seller,
          company_name: null,
          gstin: null,
          address: null,
          address_line1: null,
        },
      },
      {
        data: {
          seller_settings: {
            name: "Configured Company",
            gstin: "27CONFIGURED1Z5",
            address: "Configured Street",
            state_code: "27",
          },
        },
      },
      "C-1",
    );

    expect(html).toContain("Configured Company");
    expect(html).toContain("27CONFIGURED1Z5");
    expect(html).toContain("Configured Street");
    expect(html).not.toContain("Seller address not provided");
  });

  it("waits for print images and hides unavailable images", async () => {
    let naturalWidth = 0;
    const imageHandlers: Partial<Record<"load" | "error", EventListener>> = {};
    const image = {
      complete: false,
      get naturalWidth() {
        return naturalWidth;
      },
      currentSrc: "/storage/company.webp",
      src: "/storage/company.webp",
      addEventListener: vi.fn(
        (type: "load" | "error", handler: EventListener) => {
          imageHandlers[type] = handler;
        },
      ),
    } as unknown as HTMLImageElement;
    const print = vi.fn();
    const afterPrintHandlers: EventListener[] = [];
    const frameHandlers: Partial<Record<"load" | "error", EventListener>> = {};
    const printWindow = {
      document: {
        fonts: { ready: Promise.resolve() },
        images: [image],
      },
      addEventListener: vi.fn((_type: string, handler: EventListener) =>
        afterPrintHandlers.push(handler),
      ),
      print,
    } as unknown as Window;
    const removeFrame = vi.fn();
    const frame = {
      style: {},
      srcdoc: "",
      contentWindow: printWindow,
      addEventListener: vi.fn(
        (type: "load" | "error", handler: EventListener) => {
          frameHandlers[type] = handler;
        },
      ),
      remove: removeFrame,
    } as unknown as HTMLIFrameElement;
    vi.spyOn(window.document, "createElement").mockReturnValue(frame);
    vi.spyOn(window.document.body, "appendChild").mockImplementation(
      (child) => {
        frameHandlers.load?.(new Event("load"));
        return child;
      },
    );
    const open = vi.spyOn(window, "open");

    const pendingPrint = printFrontendDocument(invoice, {}, "C-1");
    frameHandlers.load?.(new Event("load"));
    await vi.waitFor(() => {
      expect(image.addEventListener).toHaveBeenCalledWith(
        "load",
        expect.any(Function),
        { once: true },
      );
    });
    expect(open).not.toHaveBeenCalled();
    expect(print).not.toHaveBeenCalled();
    naturalWidth = 100;
    imageHandlers.load?.(new Event("load"));
    await pendingPrint;
    expect(print).toHaveBeenCalledOnce();
    afterPrintHandlers[0]?.(new Event("afterprint"));
    expect(removeFrame).toHaveBeenCalledOnce();

    const brokenImage = {
      complete: true,
      naturalWidth: 0,
      currentSrc: "/storage/missing.webp",
      src: "/storage/missing.webp",
    } as HTMLImageElement;
    const brokenPrint = vi.fn();
    const brokenPrintWindow = {
      document: {
        fonts: { ready: Promise.resolve() },
        images: [brokenImage],
      },
      addEventListener: vi.fn(),
      print: brokenPrint,
    } as unknown as Window;
    const brokenFrame = {
      style: {},
      srcdoc: "",
      contentWindow: brokenPrintWindow,
      addEventListener: vi.fn(
        (type: "load" | "error", handler: EventListener) => {
          if (type === "load") handler(new Event("load"));
        },
      ),
      remove: vi.fn(),
    } as unknown as HTMLIFrameElement;
    vi.mocked(window.document.createElement).mockReturnValue(brokenFrame);
    await printFrontendDocument(invoice, {}, "C-1");
    expect(brokenPrint).toHaveBeenCalledOnce();
  });

  it("renders balanced journal voucher columns and rejects unbalanced entries", () => {
    const balanced = buildJournalVoucherPdfHtml(
      {
        document: {
          document_type: "journal_voucher",
          document_number: "JV-1TC/2026-27/001",
          entry_date: "2026-04-02",
          financial_year: { name: "2026-27" },
          reference: "REF-1",
          narration: "Opening entry",
          status: "posted",
          lines: [
            {
              line_number: 1,
              account_name: "Accounts Receivable",
              description: "Customer balance",
              debit: "16500.00",
              credit: "0.00",
            },
            {
              line_number: 2,
              account_name: "Sales",
              description: "Sales entry",
              debit: "0.00",
              credit: "16500.00",
            },
          ],
        },
      },
      {
        legal_name: "Centrica One Finance Limited",
        trade_name: "Centrica One",
        address: {
          address_line1: "12 Finance Street",
          state_code: "MH",
          postal_code: "400001",
        },
        gstin: "27ABCDE1234F1Z5",
        pan: "ABCDE1234F",
        email: "finance@example.test",
        phone: "+91 22 1234 5678",
      },
      "C-1",
    );
    expect(balanced).toContain("JOURNAL VOUCHER");
    expect(balanced).toContain("Centrica One Finance Limited");
    expect(balanced).toContain("12 Finance Street");
    expect(balanced).toContain("27ABCDE1234F1Z5");
    expect(balanced).toContain("Opening entry");
    expect(balanced).toContain("Issued by");
    expect(balanced).toContain("Issued at");
    expect(balanced).not.toContain("Posted by");
    expect(balanced).not.toContain("Posted at");
    expect(balanced).toContain("<th>Party / Company</th>");
    expect(balanced).not.toContain("No party linked");
    expect(balanced).toContain("<td>—</td>");
    expect(balanced).not.toContain("<td>Accounts Receivable</td>");
    expect(balanced).not.toContain("<td>Sales</td>");
    expect(balanced).toContain(
      '<div class="fact"><span class="label">Journal Voucher#:</span><strong>JV-1TC/2026-27/001</strong></div>',
    );
    expect(balanced).toContain("This is a computer generated document");
    expect(balanced).toContain("Authorized Signatory");
    expect(balanced).not.toContain("Powered by");
    expect(balanced).not.toContain("voucher-details");
    expect(balanced).not.toContain("Prepared by");
    expect(balanced).not.toContain("Authorized signature");

    expect(() =>
      buildJournalVoucherPdfHtml(
        {
          document: {
            document_type: "journal_voucher",
            lines: [
              {
                account_name: "Accounts Receivable",
                debit: "10.00",
                credit: "0.00",
              },
            ],
          },
        },
        {},
        "C-1",
      ),
    ).toThrow("unbalanced journal");
  });

  it("includes the voucher name and available vendor profile in the PDF", () => {
    const html = buildJournalVoucherPdfHtml(
      {
        document: {
          document_type: "journal_voucher",
          document_number: "JV-1TC/2026-27/001",
          name: "Supplier payment",
          entry_date: "2026-04-02",
          financial_year: { name: "2026-27" },
          narration: "Supplier payment",
          status: "posted",
          lines: [
            {
              account_id: "cash",
              debit: "100.00",
              credit: "0.00",
              account: { type: "asset" },
            },
            {
              account_id: "payables",
              party_id: "vendor-1",
              display_account_name: "Acme Supplies",
              debit: "0.00",
              credit: "100.00",
              account: {
                code: "SYS-AP",
                name: "Trade payables",
                type: "liability",
              },
              party: {
                id: "vendor-1",
                display_name: "Acme Supplies",
                type: "vendor",
              },
            },
          ],
        },
      },
      {},
      "C-1",
      [
        {
          id: "vendor-1",
          type: "vendor",
          display_name: "Acme Supplies",
          legal_name: "Acme Supplies Private Limited",
          gstin: "27ABCDE1234F1Z5",
          phone: "+91 22 1234 5678",
          email: "accounts@acme.example",
          state_code: "MH",
          addresses: [
            {
              type: "billing",
              name: "Accounts",
              address_line1: "12 Supplier Road",
              address_line2: "Floor 2",
              city: "Mumbai",
              state_code: "MH",
              postal_code: "400001",
              country: "India",
            },
          ],
        },
      ],
    );

    expect(html).toContain("Supplier payment");
    expect(html).toContain("<td>Acme Supplies</td>");
    expect(html).not.toContain("SYS-AP - Trade payables");
    expect(html).not.toContain("Trade payables");
    expect(html).toContain("Acme Supplies Private Limited");
    expect(html).toContain("27ABCDE1234F1Z5");
    expect(html).toContain("+91 22 1234 5678");
    expect(html).toContain("accounts@acme.example");
    expect(html).toContain("State code");
    expect(html).toContain(
      "12 Supplier Road, Floor 2, Mumbai, MH, 400001, India",
    );
    expect(html).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
  });
});
