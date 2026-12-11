import QRCode from "qrcode";
import { amountInIndianWords } from "../prototypes/invoiceModel";
import {
  addMoney,
  compareMoney,
  formatIndianRupees,
  roundMoney,
  subtractMoney,
} from "../../shared/lib/money";
import { copyLabelForType } from "./salesLogic";

type PdfRecord = Record<string, unknown>;

function record(value: unknown): PdfRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as PdfRecord)
    : undefined;
}

function text(...values: unknown[]): string | undefined {
  return values.find(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );
}

function num(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (typeof value === "string" && value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "2026-06-01" -> "01 Jun 2026" (Swipe pads the day to two digits) */
function dateText(value: unknown): string {
  if (typeof value !== "string") return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = monthNames[Number(match[2]) - 1];
  return month ? `${match[3]} ${month} ${match[1]}` : value;
}

/** "2026-06-05" -> "05-06-2026" (used in the "Paid via ... on ..." line) */
function dateDmy(value: unknown): string {
  if (typeof value !== "string") return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function pdfFilenameBase(value: unknown, fallback: string): string {
  const raw =
    typeof value === "string" || typeof value === "number"
      ? String(value).trim()
      : "";
  const safe = Array.from(raw, (character) => {
    const code = character.charCodeAt(0);
    return '<>:"/\\|?*'.includes(character) || code <= 0x1f ? "_" : character;
  })
    .join("")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim();
  return safe || fallback;
}

export function pdfFilename(value: unknown, fallback: string): string {
  return `${pdfFilenameBase(value, fallback)}.pdf`;
}

function money(value: unknown): string {
  return formatIndianRupees(
    typeof value === "string" || typeof value === "number"
      ? String(value)
      : "0.00",
  );
}

/** Amount without a currency symbol, whatever formatIndianRupees returns. */
function plain(value: unknown): string {
  return money(value).replace(/^\s*(?:₹|Rs\.?|INR)\s*/i, "");
}

function rupee(value: unknown): string {
  return `₹${plain(value)}`;
}

/** "16500.00" -> "16500", "16500.5" -> "16500.50" (Swipe: "₹16500 Paid via UPI") */
function rupeeCompact(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number")
    return rupee(value);
  const [whole, fraction] = roundMoney(String(value)).split(".");
  return `₹${fraction === "00" ? whole : `${whole}.${fraction}`}`;
}

/** 18.0 -> "18.0" (totals block: "IGST 18.0%") */
function rateText(value: unknown): string {
  const rate = Number(value);
  return Number.isFinite(rate) ? rate.toFixed(1) : "";
}

/** 18 -> "18", 2.5 -> "2.5" (discount percentage column) */
function rateShort(value: unknown): string {
  const rate = num(value);
  return rate === undefined ? "" : String(Number(rate.toFixed(2)));
}

function toStr(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

function addressText(value: unknown): string {
  if (typeof value === "string") return value;
  const address = record(value);
  if (!address) return "";
  return [
    address.address_line1,
    address.address_line2,
    address.city,
    address.state_name ?? address.state_code,
    address.pincode ?? address.postal_code,
  ]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(", ");
}

/**
 * Swipe prints addresses on separate lines:
 *   line 1  address_line1
 *   line 2  address_line2 (if any)
 *   last    city, state, pincode
 */
function addressLines(value: unknown): string[] {
  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
  const address = record(value);
  if (!address) return [];
  const place = [
    toStr(address.city),
    toStr(address.state_name ?? address.state_code),
    toStr(address.pincode ?? address.postal_code),
  ]
    .filter((part) => part.trim() !== "")
    .join(", ");
  return [toStr(address.address_line1), toStr(address.address_line2), place]
    .filter((line) => line.trim() !== "")
    .map((line) => line.replace(/^\s+/, ""));
}

function copyLabel(
  document: PdfRecord,
  type: "tax_invoice" | "quote" | "proforma" = "tax_invoice",
): string {
  const selectedLabel = copyLabelForType(document.copy_type);
  if (
    selectedLabel &&
    (type !== "tax_invoice" || document.copy_type !== "original")
  ) {
    return selectedLabel;
  }
  const label = text(document.copy_label);
  if (label) return label;
  return selectedLabel ?? "ORIGINAL FOR RECIPIENT";
}

function amountWords(value: unknown): string {
  const result = amountInIndianWords(String(value ?? "0.00"));
  const match = /^Rupees (.*?)(?: and Paise (.*?))? Only$/.exec(result);
  if (!match) return result;
  // Swipe separates the Indian groups with commas: "Sixteen Thousand, Five Hundred"
  const grouped = match[1].replace(
    /(Thousand|Lakh|Crore|Arab|Kharab)(?= \S)/g,
    "$1,",
  );
  const rupees = `${grouped} Rupees`;
  return match[2]
    ? `INR ${rupees} and Paise ${match[2]} Only.`
    : `INR ${rupees} Only.`;
}

function quantityText(value: unknown): string {
  const raw = toStr(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) return "";
  const [, sign, whole, fraction = ""] = match;
  const normalizedFraction = fraction.replace(/0+$/, "");
  return `${sign}${whole}${normalizedFraction ? `.${normalizedFraction}` : ""}`;
}

function stateText(code: unknown, name?: unknown): string {
  const normalizedCode = toStr(code).trim();
  const normalizedName = toStr(name).trim().toUpperCase();
  return [normalizedCode, normalizedName].filter(Boolean).join("-");
}

function imageDataUri(value: unknown): string | undefined {
  const source = text(value);
  return /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(source ?? "")
    ? source
    : undefined;
}

function invoiceType(value: unknown): "tax_invoice" | "quote" | "proforma" {
  if (value === "quote" || value === "sales_quote") return "quote";
  if (value === "proforma" || value === "sales_proforma") return "proforma";
  return "tax_invoice";
}

function itemTaxAmount(item: PdfRecord): string {
  const direct = item.tax_amount ?? item.tax_total;
  if (typeof direct === "string" || typeof direct === "number")
    return String(direct);
  const parts = [item.cgst_amount, item.sgst_amount, item.igst_amount]
    .filter(
      (value): value is string | number =>
        typeof value === "string" || typeof value === "number",
    )
    .map(String);
  return parts.length > 0 ? addMoney(...parts) : "0.00";
}

function itemTaxRate(item: PdfRecord, fallback: unknown): string {
  const explicitIgstRate = num(item.igst_rate);
  const explicitRate = num(item.tax_rate);
  const cgst = num(item.cgst_rate);
  const sgst = num(item.sgst_rate);
  if (explicitIgstRate !== undefined && explicitIgstRate > 0)
    return rateShort(explicitIgstRate);
  if (cgst !== undefined && sgst !== undefined && cgst + sgst > 0)
    return rateShort(cgst + sgst);
  if (explicitRate !== undefined && explicitRate > 0)
    return rateShort(explicitRate);
  if (explicitRate === 0 || explicitIgstRate === 0) return "0";
  const fallbackRate = num(fallback);
  return fallbackRate === undefined ? "" : rateShort(fallbackRate);
}

function totalsRow(label: string, value: string, className = ""): string {
  return `<div class="inv-trow${className ? ` ${className}` : ""}"><span class="lbl">${escapeHtml(label)}</span><span class="val">${escapeHtml(value)}</span></div>`;
}

function isZeroMoney(value: unknown): boolean {
  try {
    return compareMoney(String(value ?? "0"), "0") === 0;
  } catch {
    return false;
  }
}

function taxTotalRows(
  totals: PdfRecord,
  document: PdfRecord,
  items: PdfRecord[],
  fallbackRate?: string,
): string {
  const rate = totals.tax_rate ?? document.tax_rate ?? fallbackRate;
  const groups = new Map<string, { label: string; amount: string }>();
  const addGroup = (label: string, rateValue: unknown, amount: unknown) => {
    if (
      (typeof amount !== "string" && typeof amount !== "number") ||
      isZeroMoney(amount)
    )
      return;
    const formattedRate = rateText(rateValue);
    const taxLabel = formattedRate ? `${label} ${formattedRate}%` : label;
    const key = `${label}:${formattedRate}`;
    const existing = groups.get(key);
    groups.set(key, {
      label: taxLabel,
      amount: existing
        ? addMoney(existing.amount, String(amount))
        : String(amount),
    });
  };

  for (const item of items) {
    const combinedRate = num(itemTaxRate(item, fallbackRate));
    const hasComponentAmounts = [
      item.cgst_amount,
      item.sgst_amount,
      item.igst_amount,
    ].some(
      (amount) => typeof amount === "string" || typeof amount === "number",
    );
    if (!hasComponentAmounts) continue;

    const halfRate = combinedRate === undefined ? undefined : combinedRate / 2;
    const cgstRate = num(item.cgst_rate);
    const sgstRate = num(item.sgst_rate);
    const igstRate = num(item.igst_rate);
    addGroup(
      "CGST",
      cgstRate !== undefined && cgstRate > 0 ? cgstRate : halfRate,
      item.cgst_amount,
    );
    addGroup(
      "SGST",
      sgstRate !== undefined && sgstRate > 0 ? sgstRate : halfRate,
      item.sgst_amount,
    );
    addGroup(
      "IGST",
      igstRate !== undefined && igstRate > 0
        ? igstRate
        : (item.tax_rate ?? fallbackRate),
      item.igst_amount,
    );
  }

  if (groups.size === 0) {
    const cgst = totals.cgst_amount ?? totals.cgst_total;
    const sgst = totals.sgst_amount ?? totals.sgst_total;
    const igst = totals.igst_amount ?? totals.igst_total;
    const halfRate = num(rate);
    addGroup(
      "CGST",
      totals.cgst_rate ?? (halfRate ? halfRate / 2 : undefined),
      cgst,
    );
    addGroup(
      "SGST",
      totals.sgst_rate ?? (halfRate ? halfRate / 2 : undefined),
      sgst,
    );
    addGroup("IGST", totals.igst_rate ?? rate, igst);

    if (groups.size === 0) {
      const taxAmount =
        totals.tax_amount ?? totals.tax_total ?? document.tax_amount;
      if (
        taxAmount !== undefined &&
        taxAmount !== null &&
        !isZeroMoney(taxAmount)
      ) {
        const taxType = text(totals.tax_type, document.tax_type) ?? "GST";
        addGroup(taxType, rate, taxAmount);
      }
    }
  }

  const rows = [...groups.values()].map(({ label, amount }) =>
    totalsRow(label, rupee(amount)),
  );
  const roundOff = totals.round_off ?? totals.round_off_amount;
  if (
    (typeof roundOff === "string" || typeof roundOff === "number") &&
    !isZeroMoney(roundOff)
  ) {
    const raw = String(roundOff);
    rows.push(
      totalsRow(
        "Round Off",
        raw.startsWith("-") ? `-${rupee(raw.slice(1))}` : rupee(raw),
      ),
    );
  }
  return rows.join("");
}

function sellerAddress(seller: PdfRecord): string {
  return (
    addressText(seller.address) ||
    addressText(seller) ||
    "Seller address not provided"
  );
}

function isJournal(data: PdfRecord): boolean {
  const document = record(data.document) ?? data;
  const type = text(document.document_type, data.document_type)?.toLowerCase();
  return type === "journal" || type === "journal_voucher";
}

function sellerSettingsRecord(value: unknown): PdfRecord {
  let current = record(value) ?? {};
  for (let depth = 0; depth < 3; depth += 1) {
    const nested =
      record(current.seller_settings) ??
      record(current.seller) ??
      record(current.data);
    if (!nested) break;
    current = nested;
  }
  return current;
}

function mergeNonEmpty(...sources: Array<PdfRecord | undefined>): PdfRecord {
  const result: PdfRecord = {};
  for (const source of sources) {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (value !== null && value !== undefined && value !== "") {
        result[key] = value;
      }
    }
  }
  return result;
}

function requireTaxInvoiceFields(
  seller: PdfRecord,
  document: PdfRecord,
  customer: PdfRecord,
  items: PdfRecord[],
  taxableAmount: unknown,
  grandTotal: unknown,
  placeText: string,
): void {
  const missing: string[] = [];
  const required = (key: string, value: unknown) => {
    if (typeof value !== "string" || value.trim() === "") missing.push(key);
  };
  required(
    "seller.company_name",
    text(seller.company_name, seller.name, seller.legal_name),
  );
  required(
    "seller.address",
    addressText(seller.address) || addressText(seller),
  );
  required("seller.gstin", text(seller.gstin));
  if (document.preview_only !== true) {
    required(
      "document.document_number",
      text(document.document_number, document.number),
    );
  }
  required("document.document_date", text(document.document_date));
  required("document.due_date", text(document.due_date));
  required(
    "customer.customer_name",
    text(
      customer.customer_name,
      customer.display_name,
      customer.legal_name,
      customer.name,
    ),
  );
  required(
    "customer.billing_address",
    addressText(customer.billing_address) ||
      addressText(customer.address) ||
      (Array.isArray(customer.addresses)
        ? addressText(
            customer.addresses.find(
              (address) => record(address)?.type === "billing",
            ),
          )
        : ""),
  );
  required("document.place_of_supply", placeText);
  if (items.length === 0) missing.push("document.lines");
  items.forEach((item, index) => {
    if (!text(item.item_name, item.name, item.description))
      missing.push(`document.lines[${index}].item_name`);
    if (
      num(item.rate ?? item.unit_price) === undefined ||
      num(item.quantity) === undefined ||
      num(item.taxable_value ?? item.taxable_amount) === undefined ||
      num(item.amount ?? item.line_total ?? item.total ?? item.line_amount) ===
        undefined
    ) {
      missing.push(`document.lines[${index}].amounts`);
    }
    if (
      num(item.tax_amount) === undefined &&
      num(item.cgst_amount) === undefined &&
      num(item.sgst_amount) === undefined &&
      num(item.igst_amount) === undefined
    ) {
      missing.push(`document.lines[${index}].tax_amount`);
    }
  });
  if (num(taxableAmount) === undefined) missing.push("totals.taxable_amount");
  if (num(grandTotal) === undefined) missing.push("totals.grand_total");

  if (missing.length > 0) {
    throw new Error(
      `Cannot print tax invoice. Missing required fields: ${missing.join(", ")}.`,
    );
  }
}

/** A4 invoice layout. Calibri is preferred when installed on the client. */
const INVOICE_CSS = `
      @page { size: A4; margin: 0; }
      @page taxInvoice {
        size: A4;
        margin: 0;
        @bottom-left {
          content: "Page " counter(page) " / " counter(pages);
          height: 18px;
          margin-bottom: 12px;
          margin-left: 32px;
          color: #141414;
          font: 600 11.8px/13.2px Calibri, Arial, sans-serif;
        }
      }
      * { box-sizing: border-box; }
      html, body { margin: 0; background: #fff; }
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .inv-page {
        --inv-font: Calibri, Arial, sans-serif;
        --ink: #141414; --label: #333333; --muted: #555555; --red: #f5222d;
        --slate: #a1bdca; --th-bg: #f7fafc; --total-rule: #7a7a7a; --wm: #e8e8e8;
        position: relative; width: 210mm; min-height: 296mm;
        padding: 27px 32px 0; background: #fff; color: var(--ink);
        font: 400 13px/17px var(--inv-font); letter-spacing: -0.012em;
      }
      .inv-page.tax-invoice { page: taxInvoice; --total-rule: #333; }
      .inv-page.tax-invoice .inv-copy { font-size: 11.5px; letter-spacing: 0.9px; }
      .inv-page.tax-invoice .inv-meta .v { font-size: 14px; }
      .inv-page.tax-invoice .inv-meta .v.reg { font-weight: 400; }
      .inv-page.tax-invoice .inv-table thead th {
        border-top-width: 1.333px;
        border-bottom-width: 1.333px;
        font-size: 11.5px;
        font-weight: 600;
      }
      .inv-page.tax-invoice .inv-table tbody.inv-item-group {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .inv-page.tax-invoice .inv-table tbody.inv-item-group .inv-item-main-row td {
        border-bottom: 0;
        vertical-align: bottom;
      }
      .inv-page.tax-invoice .inv-table tbody.inv-item-group .inv-item-meta-row td {
        border-bottom: 1px solid var(--slate);
      }
      .inv-page.tax-invoice .inv-grand::before { left: 95px; }
      .inv-page.tax-invoice .inv-words { border-bottom-width: 1.333px; }
      .inv-page.tax-invoice .inv-words .l { font-size: 11px; }
      .inv-page.tax-invoice .inv-footer a {
        font-size: 12.5px;
        font-weight: 600;
      }
      .inv-page.tax-invoice .inv-footer .pg { display: none; }
      .inv-page p { margin: 0; }
      .inv-content { position: relative; z-index: 1; }
      /* The footer is position:fixed (repeats on every printed page). The outer
         table's <tfoot> repeats too, so it reserves that space on every page and
         long invoices never run underneath the footer. */
      .inv-frame { width: 100%; border-collapse: collapse; }
      .inv-frame > tbody > tr > td, .inv-frame > tfoot > tr > td { padding: 0; vertical-align: top; }
      .inv-frame > tfoot { display: table-footer-group; }
      .inv-foot-space { height: 64px; }
      .inv-watermark {
        position: fixed; top: 50%; left: 50%; z-index: 0;
        transform: translate(-50%, -50%) rotate(-45deg);
        white-space: nowrap; font-weight: 900; letter-spacing: -0.03em; line-height: 1;
        color: var(--wm); -webkit-text-stroke: 0.5px var(--wm);
        pointer-events: none; user-select: none;
      }
      .inv-topstrip { display: flex; justify-content: space-between; align-items: flex-start; height: 26px; }
      .inv-title { font: 700 15.5px/26px var(--inv-font); letter-spacing: 0.18em; color: var(--red); }
      .inv-copy { font: 600 11px/22px var(--inv-font); letter-spacing: 1.3px; color: var(--label); }
      .inv-note { margin-top: 2px; font-weight: 700; text-align: right; }
      .inv-seller { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 4px; }
      .inv-seller-name { margin: 0; font: 700 21.3px/28px var(--inv-font); letter-spacing: -0.03em; color: var(--ink); }
      .inv-ids, .inv-line { line-height: 15.5px; font-size: 13.4px; }
      .inv-line .val { font-size: 14px; }
      .inv-ids .k, .inv-line .k { font-weight: 600; color: var(--label); }
      .inv-ids .v { font-weight: 700; }
      .inv-ids .k, .inv-line .k { font-size: 12.5px; }
      .inv-ids span, .inv-line span { line-height: 1; }
      .inv-line.mob { margin-top: 0.6px; }
      .inv-line.web { margin-top: 1.2px; }
      .inv-ids .gap, .inv-line .gap { display: inline-block; width: 14px; }
      .inv-logo { display: block; width: 216px; height: auto; margin-top: 2px; flex: none; }
      .inv-meta { display: grid; grid-template-columns: 240.8px 241px 1fr; margin-top: 15.7px; line-height: 20px; }
      .inv-meta .k { font-weight: 600; color: var(--label); }
      .inv-meta .v { font-size: 15.5px; font-weight: 700; }
      .inv-meta .v.reg { font-weight: 400; }
      .inv-parties { display: grid; grid-template-columns: 240.8px 241px 1fr; margin-top: 12px; line-height: 16.7px; }
      .inv-label { font-weight: 600; font-size: 11.9px; color: var(--label); line-height: 17px; margin-bottom: 3px; }
      .inv-b { font-weight: 700; }
      .inv-pos { margin-top: 4.7px; }
      .inv-page.tax-invoice .inv-pos { margin-top: 6.7px; }
      .inv-pos .inv-label { margin-bottom: 0; font-size: 12.2px; }
      .inv-pos .inv-b { font-size: 12.6px; }
      .inv-table { width: 100%; margin-top: 13px; border-collapse: collapse; table-layout: fixed; }
      .inv-table thead { display: table-header-group; }
      .inv-table thead th {
        height: 21px; padding: 0 6px; background: var(--th-bg);
        border-top: 1.33px solid var(--red); border-bottom: 1.33px solid var(--red);
        font: 600 13px/18px var(--inv-font); color: var(--label); text-align: left;
      }
      .inv-table thead th.r { text-align: right; }
      .inv-table tbody tr { break-inside: avoid; }
      .inv-table tbody td { padding: 3px 6px 3.5px; vertical-align: top; border-bottom: 1px solid var(--slate); }
      .inv-table tbody td.num { text-align: right; }
      .inv-page:not(.tax-invoice) .inv-table tbody td.num { padding-top: 19.5px; }
      .inv-table tbody td.idx { text-align: left; }
      .inv-table tbody td.rate { font-weight: 600; }
      .inv-item-name { font-weight: 600; line-height: 16.4px; }
      .inv-sac { color: var(--label); font-size: 12.2px; margin-top: 1.2px; }
      .inv-period { font-weight: 600; font-size: 12.65px; margin-top: 1.5px; }
      .inv-totals { width: 300px; margin-left: auto; break-inside: avoid; }
      .inv-trow { display: grid; grid-template-columns: 1fr 160px; font-weight: 600; font-size: 12.3px; }
      .inv-trow .lbl { text-align: right; }
      .inv-trow .val { text-align: right; padding-right: 6px; }
      .inv-grand { position: relative; margin-top: 2.8px; height: 23px; font-size: 18.2px; line-height: 26px; font-weight: 700; }
      .inv-grand::before { content: ''; position: absolute; top: 0; left: 95px; right: 0; height: 1px; background: var(--total-rule); }
      .inv-words {
        display: flex; justify-content: space-between; align-items: center;
        height: 17px; margin-top: 1.3px; padding: 0 6px; border-bottom: 1.33px solid var(--red);
      }
      .inv-words .l { font-size: 11.5px; color: var(--muted); }
      .inv-words .rt { font-size: 12px; }
      .inv-paid { text-align: right; padding-right: 6px; break-inside: avoid; }
      .inv-paid-badge { display: flex; justify-content: flex-end; align-items: center; gap: 5px; height: 17px; font-weight: 700; font-size: 12.6px; }
      .inv-paid-line { margin-top: 1.4px; font-weight: 700; font-size: 12.9px; }
      .inv-bottom { display: grid; grid-template-columns: 139px 1fr 232px; margin-top: 15px; align-items: start; break-inside: avoid; }
      .inv-upi { padding-left: 3px; }
      .inv-upi .t, .inv-bank .t { font-weight: 700; }
      .inv-upi svg, .inv-upi img { display: block; width: 100px; height: 100px; margin-top: 3.5px; object-fit: contain; }
      .inv-bank dl { display: grid; grid-template-columns: 109px 1fr; margin: 3px 0 0; line-height: 18.75px; }
      .inv-bank dt { color: #3c3c3c; }
      .inv-bank dd { margin: 0; font-weight: 500; font-size: 12.4px; }
      .inv-sign { margin-top: 12px; padding-right: 16px; text-align: right; }
      .inv-sign .for { color: var(--muted); font-size: 12px; line-height: 16px; }
      .inv-sign-img { display: flex; justify-content: flex-end; height: 70px; margin-top: 6px; position: relative; }
      .inv-sign-img img { height: 70px; width: 70px; object-fit: contain; }
      .inv-sign-img img.sig { position: absolute; right: 10px; top: 6px; height: 58px; width: auto; }
      .inv-sign .cap { color: var(--muted); font-size: 12px; margin-top: 13.8px; }
      .inv-notes { margin-top: 14.1px; }
      .inv-notes .t { font-weight: 700; font-size: 12px; line-height: 16px; }
      .inv-notes .txt { margin-top: 1px; font-size: 12.1px; line-height: 18px; }
      .inv-terms { margin-top: 4px; }
      .inv-terms .t { font-weight: 700; font-size: 12px; line-height: 16px; }
      .inv-terms .txt { margin-top: 3.9px; font-size: 10.8px; line-height: 12.5px; }
      .inv-terms .txt + .txt { margin-top: 12.5px; }
      .inv-footer { position: fixed; left: 32px; bottom: 33px; z-index: 1; line-height: 13.2px; color: #667085; }
      .inv-footer a { color: #667085; text-decoration: underline; font-size: 12px; }
      .inv-footer .pg { font-weight: 600; font-size: 11.8px; }
      .inv-footer .page-count::before { content: counter(page) " / " counter(pages); }
      .inv-footer .disclaimer { margin-top: 1px; font-size: 11.8px; font-weight: 400; }
      .inv-footer-right { position: fixed; right: 32px; bottom: 26px; z-index: 1; text-align: right; font-size: 11.5px; font-weight: 600; }
      .inv-footer-right img { display: block; height: 30px; margin: 2px 0 0 auto; }
      .inv-footer-right a { color: inherit; text-decoration: none; }
      @media print { button { display: none; } }
`;

const CHECK_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#2dbd6e"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export async function buildFrontendDocumentPdfHtml(
  input: unknown,
  sellerResponse: unknown,
  companyId: string,
): Promise<string> {
  const root = record(input) ?? {};
  const document = record(root.document) ?? root;
  if (isJournal(root))
    return buildJournalVoucherPdfHtml(root, sellerResponse, companyId);

  const configuredSeller = sellerSettingsRecord(sellerResponse);
  const documentSeller = record(root.seller) ?? {};
  const seller = mergeNonEmpty(configuredSeller, documentSeller);
  const customer =
    record(root.customer) ??
    record(document.customer) ??
    record(document.party) ??
    {};
  const totals = record(root.totals) ?? record(document.totals) ?? {};
  const paymentStatus = record(root.payment_status) ?? {};
  const paymentDetails = record(root.payment_details) ?? seller;
  const signature = record(root.signature) ?? seller;
  const footer = record(root.footer) ?? {};
  const type = invoiceType(document.document_type ?? root.document_type);
  const isDraftPreview =
    type === "tax_invoice" && document.preview_only === true;
  const title =
    type === "quote"
      ? "QUOTATION"
      : type === "proforma"
        ? "PROFORMA INVOICE"
        : "TAX INVOICE";
  const usesTaxInvoiceLayout =
    type === "tax_invoice" || type === "quote" || type === "proforma";
  const documentNumber =
    text(document.document_number, document.number) ??
    (type === "tax_invoice" && !isDraftPreview ? "" : "Draft");
  const numberCopyLabel = isDraftPreview
    ? "DRAFT PREVIEW"
    : copyLabel(document, type);
  const grandTotal = String(
    totals.total ??
      totals.grand_total ??
      document.grand_total ??
      document.total ??
      (type === "tax_invoice" ? "" : "0.00"),
  );
  const taxableAmount =
    totals.taxable_amount ??
    totals.taxable_value ??
    totals.subtotal ??
    document.taxable_amount ??
    document.subtotal ??
    (type === "tax_invoice" ? "" : "0.00");
  const tdsAmount =
    totals.tds_amount ??
    totals.tds_total ??
    document.tds_total ??
    document.tds_amount;
  const hasTdsAmount =
    (typeof tdsAmount === "string" || typeof tdsAmount === "number") &&
    String(tdsAmount).trim() !== "" &&
    compareMoney(String(tdsAmount), "0.00") !== 0;
  const tcsAmount =
    totals.tcs_amount ??
    totals.tcs_total ??
    document.tcs_total ??
    document.tcs_amount;
  const hasTcsAmount =
    (typeof tcsAmount === "string" || typeof tcsAmount === "number") &&
    String(tcsAmount).trim() !== "";
  const sourceItems = Array.isArray(root.items)
    ? root.items
    : Array.isArray(document.items)
      ? document.items
      : Array.isArray(document.lines)
        ? document.lines
        : [];
  const items = sourceItems.map((item) => record(item) ?? {});
  const billingAddress =
    customer.billing_address ??
    customer.address ??
    (Array.isArray(customer.addresses)
      ? customer.addresses.find(
          (address) => record(address)?.type === "billing",
        )
      : undefined);
  const shippingAddress =
    customer.shipping_address ??
    (Array.isArray(customer.addresses)
      ? customer.addresses.find(
          (address) => record(address)?.type === "shipping",
        )
      : undefined) ??
    billingAddress ??
    customer.address;
  const customerName =
    text(
      customer.customer_name,
      customer.display_name,
      customer.legal_name,
      customer.name,
    ) ?? (type === "tax_invoice" ? "" : "Customer");
  const placeOfSupply =
    record(customer.place_of_supply) ?? record(document.place_of_supply);
  const placeText = placeOfSupply
    ? (text(
        placeOfSupply.display,
        stateText(
          placeOfSupply.state_code ?? placeOfSupply.code,
          placeOfSupply.state_name ?? placeOfSupply.name,
        ),
      ) ?? (type === "tax_invoice" ? "" : "—"))
    : (text(customer.place_of_supply, document.place_of_supply) ??
      (type === "tax_invoice" ? "" : "—"));
  if (type === "tax_invoice") {
    requireTaxInvoiceFields(
      seller,
      document,
      customer,
      items,
      taxableAmount,
      grandTotal,
      placeText,
    );
  }
  const paymentAmount =
    paymentStatus.amount_paid ?? document.paid_amount ?? "0.00";
  const reportedBalance = paymentStatus.balance_due ?? document.balance;
  const paidAmountText = String(paymentAmount);
  const totalAmountText = String(grandTotal);
  const computedBalance =
    num(totalAmountText) === undefined
      ? ""
      : num(paidAmountText) === undefined
        ? totalAmountText
        : compareMoney(totalAmountText, paidAmountText) > 0
          ? subtractMoney(totalAmountText, paidAmountText)
          : "0.00";
  const balanceDue =
    num(reportedBalance) === undefined
      ? computedBalance
      : String(reportedBalance);
  const showPayment = type === "tax_invoice";
  const upiId = text(paymentDetails.upi_id, seller.upi_id);
  const upiQrCodeDataUri = imageDataUri(
    text(paymentDetails.upi_qr_code_data_uri, seller.upi_qr_code_data_uri),
  );
  const qrAmount = String(paymentDetails.upi_qr_amount ?? grandTotal);
  const qrInvoiceNumber =
    text(paymentDetails.upi_qr_invoice_number) ?? documentNumber;
  let qrSvg = "";
  if (
    showPayment &&
    !upiQrCodeDataUri &&
    upiId &&
    /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)
  ) {
    const qrParams = [
      ["pa", upiId],
      [
        "pn",
        text(
          paymentDetails.account_holder,
          seller.account_holder,
          seller.company_name,
        ) ?? "",
      ],
      ["am", qrAmount],
      ["cu", "INR"],
      ["tn", qrInvoiceNumber],
    ]
      .filter(([, value]) => value !== "")
      .map(([key, value]) => {
        const encoded = encodeURIComponent(value);
        return `${key}=${key === "pa" ? encoded.replaceAll("%40", "@") : encoded}`;
      })
      .join("&");
    qrSvg = await QRCode.toString(`upi://pay?${qrParams}`, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 0,
      width: 100,
    });
  }

  const sellerName =
    text(seller.company_name, seller.name, seller.legal_name) ??
    (type === "tax_invoice" ? "" : companyId);

  /* ---------- items ---------- */
  const hasDiscountColumn = items.some((item) => {
    const discountPercent = num(item.discount_percent);
    return discountPercent !== undefined && discountPercent > 0;
  });
  const itemRows = items
    .map((item, index) => {
      const variant = record(item.variant) ?? {};
      const product = record(item.product) ?? {};
      const name =
        text(item.item_name, item.name, product.name, variant.name) ??
        (type === "tax_invoice" ? "" : (text(item.description) ?? "Item"));
      const description = text(item.description);
      const sacCode = text(item.sac_code);
      const hsnCode = text(item.hsn_sac_code);
      const code = sacCode ?? hsnCode;
      const codeLabel = code?.startsWith("99") ? "SAC" : "HSN";
      const amount =
        item.amount ?? item.line_total ?? item.total ?? item.line_amount;
      const number = escapeHtml(item.serial_number ?? index + 1);
      const rateAmount = plain(item.rate ?? item.unit_price);
      const quantity = escapeHtml(
        quantityText(item.quantity) || item.quantity || "1",
      );
      const discountPercent = num(item.discount_percent);
      const discount =
        discountPercent !== undefined && discountPercent > 0
          ? `${rateShort(discountPercent)}%`
          : "";
      const taxableAmount = plain(item.taxable_value ?? item.taxable_amount);
      const taxAmount = plain(itemTaxAmount(item));
      const lineAmount = plain(amount);
      const itemName = `<div class="inv-item-name">${escapeHtml(name)}</div>`;
      const itemDetails = `${code ? `<div class="inv-sac">${codeLabel}: ${escapeHtml(code)}</div>` : ""}${description && description !== name ? `<div class="inv-period">${escapeHtml(description)}</div>` : ""}`;

      if (usesTaxInvoiceLayout) {
        return `<tbody class="inv-item-group">
          <tr class="inv-item-main-row">
            <td class="num idx">${number}</td>
            <td>${itemName}</td>
            <td class="num rate">${rateAmount}</td>
            <td class="num">${quantity}</td>
            ${hasDiscountColumn ? `<td class="num">${escapeHtml(discount)}</td>` : ""}
            <td class="num">${taxableAmount}</td>
            <td class="num">${taxAmount}</td>
            <td class="num">${lineAmount}</td>
          </tr>
          <tr class="inv-item-meta-row">
            <td></td>
            <td>${itemDetails}</td>
            <td></td><td></td>${hasDiscountColumn ? "<td></td>" : ""}<td></td><td></td><td></td>
          </tr>
        </tbody>`;
      }

      return `<tr>
        <td class="num idx">${number}</td>
        <td>
          ${itemName}
          ${itemDetails}
        </td>
        <td class="num rate">${rateAmount}</td>
        <td class="num">${quantity}</td>
        ${hasDiscountColumn ? `<td class="num">${escapeHtml(discount)}</td>` : ""}
        <td class="num">${taxableAmount}</td>
        <td class="num">${taxAmount}</td>
        <td class="num">${lineAmount}</td>
      </tr>`;
    })
    .join("");
  const itemRates = items
    .map((item) => itemTaxRate(item, undefined))
    .filter(Boolean);
  const commonItemRate =
    itemRates.length > 0 && itemRates.every((rate) => rate === itemRates[0])
      ? itemRates[0]
      : undefined;
  const totalQty = items.reduce(
    (sum, item) => sum + (num(item.quantity ?? 1) ?? 0),
    0,
  );

  /* ---------- payment ---------- */
  const paidOn = paymentStatus.paid_on ?? document.paid_on;
  const rawPaymentMode = paymentStatus.payment_mode ?? document.payment_mode;
  const paymentMode =
    typeof rawPaymentMode === "string"
      ? rawPaymentMode
          .split(/[_\s-]+/)
          .map((part) => part.toUpperCase())
          .join(" ")
      : "";
  const isPaid = (num(paymentAmount) ?? 0) > 0;
  const isFullyPaid =
    isPaid &&
    num(balanceDue) !== undefined &&
    compareMoney(String(balanceDue), "0") <= 0;
  const paidLine = `${rupeeCompact(paymentAmount)} Paid${paymentMode ? ` via ${escapeHtml(paymentMode)}` : ""}${paidOn ? ` on ${escapeHtml(dateDmy(paidOn))}` : ""}`;
  // [assumption] Swipe only shows the paid state; partial / unpaid are shown
  // in the same right-aligned slot so no payment information is lost.
  const paymentBlock =
    showPayment && isFullyPaid
      ? `<div class="inv-paid">
        <div class="inv-paid-badge">${CHECK_ICON} Amount Paid</div>
        <div class="inv-paid-line">${paidLine}</div>
      </div>`
      : "";

  /* ---------- bank / signature ---------- */
  const bankRows: Array<[string, string | undefined]> = [
    ["Bank:", text(paymentDetails.bank_name, seller.bank_name)],
    [
      "Account Holder:",
      text(paymentDetails.account_holder, seller.account_holder),
    ],
    ["Account #:", text(paymentDetails.account_number, seller.account_number)],
    ["IFSC Code:", text(paymentDetails.ifsc, seller.ifsc)],
    ["Branch:", text(paymentDetails.branch, seller.branch)],
  ];
  const bankHtml = bankRows
    .filter((row): row is [string, string] => Boolean(row[1]))
    .map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value)}</dd>`)
    .join("");

  const signatureDataUri = text(
    signature.signature_data_uri,
    seller.signature_data_uri,
  );
  const authorizedSignatory = "Authorized Signatory";

  /* ---------- notes / terms ---------- */
  const invoiceNotes = text(document.notes, configuredSeller.default_notes);
  const notes =
    type === "tax_invoice"
      ? invoiceNotes
        ? [invoiceNotes]
        : []
      : Array.from(
          new Set(
            [text(seller.default_notes), text(document.notes)].filter(
              (value): value is string => Boolean(value),
            ),
          ),
        );
  const terms =
    type === "tax_invoice"
      ? text(
          document.terms_and_conditions,
          document.terms,
          configuredSeller.default_terms,
        )
      : text(
          document.terms_and_conditions,
          document.terms,
          document.default_terms,
          footer.terms_and_conditions,
          root.terms_and_conditions,
          root.terms,
          documentSeller.default_terms,
          configuredSeller.default_terms,
          documentSeller.terms_and_conditions,
          configuredSeller.terms_and_conditions,
          seller.default_terms,
        );
  const termParagraphs = (terms ?? "")
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  /* ---------- seller header ---------- */
  const sellerLines = addressLines(seller.address ?? seller);
  const sellerAddressLines =
    sellerLines.length > 0
      ? sellerLines
      : type === "tax_invoice"
        ? []
        : [sellerAddress(seller)];
  const mobile = text(seller.mobile);
  const email = text(seller.email);
  const website = text(seller.website);
  const logo = imageDataUri(seller.logo_data_uri);

  /* ---------- footer / watermark ---------- */
  const watermark = "CENTRICA ONE";
  const watermarkSize = Math.min(
    141,
    820 / (Math.max(watermark.length, 1) * 0.58) + 1,
  );
  const pageText = (text(footer.page_text) ?? "Page X / Y").replace(
    /\s*[•|]\s*This is (?:a digitally signed document|a computer generated document and requires no signature)\.?/i,
    "",
  );
  const pageTextHtml = escapeHtml(pageText).replace(
    /Page\s+(?:X|\d+)\s*\/\s*(?:Y|\d+)/i,
    'Page <span class="page-count"></span>',
  );
  const footerLinkText =
    text(footer.link_text) ??
    (website
      ? `${text(seller.brand_name) ?? sellerName} | ${website}`
      : undefined);
  const footerLinkUrl =
    text(footer.link_url) ??
    (website
      ? /^https?:/i.test(website)
        ? website
        : `https://${website}`
      : undefined);
  const poweredByLogo = imageDataUri(seller.powered_by_logo_data_uri);
  const poweredByUrl = text(footer.powered_by_url);

  const parties = (label: string, lines: string[]) =>
    `<div><div class="inv-label">${label}</div>${lines.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}</div>`;

  return `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(pdfFilenameBase(documentNumber, "Draft"))}</title>
    <style>${INVOICE_CSS}</style>
  </head>
  <body>
    <div class="inv-page${usesTaxInvoiceLayout ? " tax-invoice" : ""}">
      ${watermark ? `<div class="inv-watermark" style="font-size:${watermarkSize.toFixed(1)}px" aria-hidden="true">${escapeHtml(watermark)}</div>` : ""}
      <table class="inv-frame"><tbody><tr><td>
      <div class="inv-content">
        <div class="inv-topstrip">
          <span class="inv-title">${title}</span>
          <span class="inv-copy">${escapeHtml(numberCopyLabel)}</span>
        </div>
        ${isDraftPreview ? '<div class="inv-note">DRAFT PREVIEW - NOT AN ISSUED TAX INVOICE</div>' : type === "proforma" ? '<div class="inv-note">This is not a tax invoice</div>' : ""}

        <div class="inv-seller">
          <div>
            <h1 class="inv-seller-name">${escapeHtml(sellerName)}</h1>
            ${
              text(seller.gstin) || text(seller.pan)
                ? `<p class="inv-ids">${text(seller.gstin) ? `<span class="k">GSTIN</span> <span class="v">${escapeHtml(seller.gstin)}</span>` : ""}${text(seller.gstin) && text(seller.pan) ? '<span class="gap"></span>' : ""}${text(seller.pan) ? `<span class="k">PAN</span> <span class="v">${escapeHtml(seller.pan)}</span>` : ""}</p>`
                : ""
            }
            ${sellerAddressLines.map((line) => `<p class="inv-line">${escapeHtml(line)}</p>`).join("")}
            ${
              mobile || email
                ? `<p class="inv-line mob">${mobile ? `<span class="k">Mobile</span> <span class="val">${escapeHtml(mobile)}</span>` : ""}${mobile && email ? '<span class="gap"></span>' : ""}${email ? `<span class="k">Email</span> <span class="val">${escapeHtml(email)}</span>` : ""}</p>`
                : ""
            }
            ${website ? `<p class="inv-line web"><span class="k">Website</span> <span class="val">${escapeHtml(website)}</span></p>` : ""}
          </div>
          ${logo ? `<img class="inv-logo" src="${escapeHtml(logo)}" alt="">` : ""}
        </div>

        <div class="inv-meta">
          <div><span class="k">${type === "quote" ? "Quote #:" : "Invoice #:"}</span> <span class="v">${escapeHtml(documentNumber)}</span></div>
          <div><span class="k">${type === "quote" ? "Quote Date:" : "Invoice Date:"}</span> <span class="v">${escapeHtml(dateText(document.document_date))}</span></div>
          <div>${
            type === "quote"
              ? `<span class="k">Valid Until:</span> <span class="v reg">${escapeHtml(dateText(document.valid_until))}</span>`
              : `<span class="k">Due Date:</span> <span class="v reg">${escapeHtml(dateText(document.due_date))}</span>`
          }</div>
        </div>

        <div class="inv-parties">
          <div>
            <div class="inv-label">Customer Details:</div>
            <div class="inv-b">${escapeHtml(customerName)}</div>
            ${text(customer.gstin) ? `<div class="inv-b">GSTIN: ${escapeHtml(customer.gstin)}</div>` : ""}
          </div>
          ${parties("Billing Address:", addressLines(billingAddress).length ? addressLines(billingAddress) : type === "tax_invoice" ? [] : ["Billing address not provided"])}
          ${parties("Shipping Address:", addressLines(shippingAddress).length ? addressLines(shippingAddress) : type === "tax_invoice" ? [] : ["Shipping address not provided"])}
        </div>

        <div class="inv-pos">
          <div class="inv-label">Place of Supply:</div>
          <div class="inv-b">${escapeHtml(placeText)}</div>
        </div>

        <table class="inv-table">
          <colgroup>
            ${
              hasDiscountColumn
                ? '<col style="width:4.1%"><col style="width:29%"><col style="width:10%"><col style="width:8%"><col style="width:10%"><col style="width:12.5%"><col style="width:13.9%"><col style="width:12.5%">'
                : '<col style="width:4.1%"><col style="width:35.1%"><col style="width:10%"><col style="width:12.5%"><col style="width:12.5%"><col style="width:13.9%"><col style="width:11.9%">'
            }
          </colgroup>
          <thead><tr><th>#</th><th>Item</th><th class="r">Rate / Item</th><th class="r">Qty</th>${hasDiscountColumn ? '<th class="r" style="padding-left:2px;padding-right:2px;font-size:10px;white-space:nowrap">Discount %</th>' : ""}<th class="r">Taxable Value</th><th class="r">Tax Amount</th><th class="r">Amount</th></tr></thead>
          ${usesTaxInvoiceLayout ? itemRows : `<tbody>${itemRows}</tbody>`}
        </table>

        <div class="inv-totals">
          ${totalsRow("Taxable Amount", rupee(taxableAmount))}
          ${taxTotalRows(totals, document, items, commonItemRate)}
          ${hasTdsAmount ? totalsRow("TDS", rupee(tdsAmount)) : ""}
          ${hasTcsAmount ? totalsRow("TCS", rupee(tcsAmount)) : ""}
          ${totalsRow("Total", rupee(grandTotal), "inv-grand")}
        </div>

        <div class="inv-words">
          <span class="l">Total Items / Qty : ${items.length} /${escapeHtml(String(Number(totalQty.toFixed(3))))}</span>
          <span class="rt">Total amount (in words): ${escapeHtml(amountWords(grandTotal))}</span>
        </div>

        ${paymentBlock}

        <div class="inv-bottom">
          <div class="inv-upi">${upiQrCodeDataUri || qrSvg ? `<div class="t">Pay using UPI:</div>${upiQrCodeDataUri ? `<img src="${escapeHtml(upiQrCodeDataUri)}" alt="UPI payment QR code">` : qrSvg}` : ""}</div>
          <div class="inv-bank">${bankHtml ? `<div class="t">Bank Details:</div><dl>${bankHtml}</dl>` : ""}</div>
          <div class="inv-sign">
            <div class="for">For ${escapeHtml(sellerName)}</div>
            <div class="inv-sign-img">
              ${signatureDataUri ? `<img class="sig" src="${escapeHtml(signatureDataUri)}" alt="Authorized Signatory">` : ""}
            </div>
            <div class="cap">${escapeHtml(authorizedSignatory)}</div>
          </div>
        </div>

        ${notes.length ? `<div class="inv-notes"><div class="t">Notes:</div>${notes.map((note) => `<div class="txt">${escapeHtml(note)}</div>`).join("")}</div>` : ""}
        ${termParagraphs.length ? `<div class="inv-terms"><div class="t">Terms and Conditions:</div>${termParagraphs.map((line) => `<div class="txt">${escapeHtml(line)}</div>`).join("")}</div>` : ""}
      </div>
      </td></tr></tbody><tfoot><tr><td><div class="inv-foot-space"></div></td></tr></tfoot></table>

      <div class="inv-footer">
        ${footerLinkText && footerLinkUrl ? `<div><a href="${escapeHtml(footerLinkUrl)}">${escapeHtml(footerLinkText)}</a></div>` : ""}
        <div class="disclaimer">This is a computer generated document and requires no signature.</div>
        <div class="pg">${pageTextHtml}</div>
      </div>
      ${
        poweredByLogo
          ? `<div class="inv-footer-right">${poweredByUrl ? `<a href="${escapeHtml(poweredByUrl)}">` : ""}<span>Powered By</span><img src="${escapeHtml(poweredByLogo)}" alt="">${poweredByUrl ? "</a>" : ""}</div>`
          : ""
      }
    </div>
  </body>
  </html>`;
}

export function buildJournalVoucherPdfHtml(
  input: unknown,
  sellerResponse: unknown,
  companyId: string,
  vendorProfiles: readonly unknown[] = [],
): string {
  const root = record(input) ?? {};
  const document = record(root.document) ?? root;
  const seller = {
    ...sellerSettingsRecord(sellerResponse),
    ...(record(root.seller) ?? {}),
  };
  const lines = Array.isArray(document.lines)
    ? document.lines.map((line) => record(line) ?? {})
    : [];
  const debitTotal = addMoney(
    ...lines.map((line) => String(line.debit ?? "0.00")),
  );
  const creditTotal = addMoney(
    ...lines.map((line) => String(line.credit ?? "0.00")),
  );
  if (compareMoney(debitTotal, creditTotal) !== 0)
    throw new Error(
      "Cannot generate a journal voucher PDF for an unbalanced journal.",
    );

  const sellerName =
    text(seller.legal_name, seller.company_name, seller.name) ?? companyId;
  const tradeName = text(seller.trade_name);
  const sellerLogo = imageDataUri(seller.logo_data_uri);
  const sellerAddressLines = addressLines(seller.address);
  if (typeof seller.address === "string" || !seller.address) {
    const region = [text(seller.state_code), text(seller.postal_code)]
      .filter(Boolean)
      .join(" ");
    if (region) sellerAddressLines.push(region);
  }
  const sellerFacts: Array<[string, string | undefined]> = [
    ["GSTIN", text(seller.gstin)],
    ["PAN", text(seller.pan)],
    ["Company code", text(seller.company_code)],
    ["Email", text(seller.email)],
    ["Phone", text(seller.phone, seller.mobile)],
    ["Website", text(seller.website)],
  ];
  const sellerFactsHtml = sellerFacts
    .filter((fact): fact is [string, string] => Boolean(fact[1]))
    .map(
      ([label, value]) =>
        `<div class="legal-fact"><span class="label">${label}</span>${escapeHtml(value)}</div>`,
    )
    .join("");
  const number = text(document.document_number, document.number) ?? "Draft";
  const financialYear = record(document.financial_year) ?? {};
  const paymentMethod = text(
    document.payment_method_label,
    document.payment_method,
  );
  const paymentMethodLabel = paymentMethod
    ? paymentMethod
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase())
    : "—";
  const status = document.status === "posted" ? "Issued" : "Draft";
  const creator = record(document.creator) ?? {};
  const poster = record(document.poster) ?? {};
  const metadataHtml = [
    ["Journal Voucher#", number],
    ["Voucher Name", text(document.name) ?? "—"],
    ["Entry Date", dateText(document.entry_date ?? document.document_date)],
    ["Status", status],
    ["Financial Year", text(financialYear.name) ?? "—"],
    ["Reference", text(document.reference) ?? "—"],
    ["Payment Method", paymentMethodLabel],
    ["Narration", text(document.narration) ?? "-"],
    ["Created by", text(creator.name) ?? "—"],
    ["Created at", dateText(document.created_at)],
    ...(document.status === "posted"
      ? [
          ["Issued by", text(poster.name) ?? "—"],
          ["Issued at", dateText(document.posted_at)],
        ]
      : []),
  ]
    .map(
      ([label, value]) =>
        `<div class="fact"><span class="label">${escapeHtml(label)}:</span><strong>${escapeHtml(value)}</strong></div>`,
    )
    .join("");
  const rows = lines
    .map((line, index) => {
      const party = record(line.party) ?? {};
      const partyName =
        text(line.party_id, party.id) !== undefined
          ? text(party.display_name, line.display_account_name, line.party_name)
          : undefined;
      const partyLabel = partyName || (index === 0 ? sellerName : "—");
      return `<tr><td>${escapeHtml(line.line_number ?? index + 1)}</td><td>${escapeHtml(partyLabel)}</td><td>${escapeHtml(text(line.description) ?? "—")}</td><td class="numeric">${rupee(line.debit)}</td><td class="numeric">${rupee(line.credit)}</td></tr>`;
    })
    .join("");
  const vendorProfilesById = new Map<string, PdfRecord>();
  for (const value of vendorProfiles) {
    const profile = record(value);
    const id = text(profile?.id);
    if (profile && id) vendorProfilesById.set(id, profile);
  }
  const partyDetails = lines.flatMap((line) => {
    const party = record(line.party) ?? {};
    const id = text(party.id, line.party_id);
    const profile = (id ? vendorProfilesById.get(id) : undefined) ?? party;
    const name = text(
      profile.display_name,
      party.display_name,
      line.party_name,
    );
    if (!name) return [];
    const account = record(line.account) ?? {};
    const isVendor =
      profile.type === "vendor" ||
      (profile.type === "both" && account.type === "liability") ||
      party.type === "vendor" ||
      (party.type === "both" && account.type === "liability");
    return [{ id: id ?? name, name, profile, isVendor }];
  });
  const uniquePartyDetails = Array.from(
    new Map(partyDetails.map((party) => [party.id, party])).values(),
  );
  const partyDetailsHtml =
    uniquePartyDetails.length > 0
      ? uniquePartyDetails
          .map(({ name, profile, isVendor }) => {
            if (!isVendor) {
              return `<div class="detail-item"><span class="label">Party</span><span>${escapeHtml(name)}</span></div>`;
            }
            const partyFacts: Array<[string, string | undefined]> = [
              ["Legal name", text(profile.legal_name)],
              ["GSTIN", text(profile.gstin)],
              ["Phone", text(profile.phone)],
              ["Email", text(profile.email)],
              ["State code", text(profile.state_code)],
            ];
            const partyFactsHtml = partyFacts
              .filter((fact): fact is [string, string] => Boolean(fact[1]))
              .map(
                ([label, value]) =>
                  `<div class="party-fact"><span class="label">${label}</span><span>${escapeHtml(value)}</span></div>`,
              )
              .join("");
            const addresses = Array.isArray(profile.addresses)
              ? profile.addresses
                  .map((value) => {
                    const address = record(value);
                    if (!address) return null;
                    const lines = addressLines(address);
                    const country = text(address.country);
                    if (country) lines.push(country);
                    const valueText = lines.join(", ");
                    if (!valueText) return null;
                    const type = text(address.type);
                    const label =
                      type === "billing"
                        ? "Billing address"
                        : type === "shipping"
                          ? "Shipping address"
                          : "Address";
                    const addressName = text(address.name);
                    return {
                      label: addressName ? `${label} — ${addressName}` : label,
                      value: valueText,
                    };
                  })
                  .filter(
                    (address): address is { label: string; value: string } =>
                      address !== null,
                  )
              : [];
            const addressesHtml = addresses
              .map(
                ({ label, value }) =>
                  `<div class="party-address"><span class="label">${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`,
              )
              .join("");
            return `<article class="party-profile"><h3>${escapeHtml(name)}</h3>${partyFactsHtml ? `<div class="party-facts">${partyFactsHtml}</div>` : ""}${addressesHtml ? `<div class="party-addresses">${addressesHtml}</div>` : ""}</article>`;
          })
          .join("")
      : `<div class="detail-item"><span class="label">Narration</span>${escapeHtml(text(document.narration) ?? "-")}</div>`;
  const issuedStamp =
    document.status === "posted"
      ? `<svg class="issued-stamp" viewBox="0 0 128 128" role="img" aria-label="Issued stamp"><circle cx="64" cy="64" r="57" fill="#ecfdf3" stroke="#12b76a" stroke-width="4"/><circle cx="64" cy="64" r="49" fill="none" stroke="#12b76a" stroke-width="1.5" stroke-dasharray="3 3"/><path d="m38 64 17 17 36-38" fill="none" stroke="#039855" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><text x="64" y="106" fill="#067647" font-family="Arial,sans-serif" font-size="16" font-weight="700" letter-spacing="2" text-anchor="middle">ISSUED</text></svg>`
      : "";

  return `<!doctype html>
  <html><head><meta charset="utf-8"><title>${escapeHtml(pdfFilenameBase(number, "journal-voucher"))}</title>
  <style>
    @page { size: A4; margin: 15mm 15mm 20mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #101828; font: 10px/1.5 Calibri, "Segoe UI", Arial, sans-serif; }
    .header { display: flex; align-items: flex-start; justify-content: space-between; gap: 28px; padding-bottom: 12px; border-bottom: 2px solid #e4e7ec; }
    .seller { flex: 1 1 60%; min-width: 0; line-height: 1.4; }
    .logo { display: block; max-width: 170px; max-height: 48px; object-fit: contain; margin-bottom: 8px; }
    .seller-name { display: block; color: #111; font-size: 16px; line-height: 1.3; }
    .trade-name, .address { margin-top: 2px; color: #333; font-size: 11px; }
    .address { white-space: pre-line; }
    .legal-facts { display: flex; flex-wrap: wrap; gap: 2px 18px; margin-top: 3px; }
    .legal-fact { display: flex; gap: 4px; min-width: 0; overflow-wrap: anywhere; color: #222; font-size: 11px; }
    .label { display: inline; margin: 0; color: #555; font-size: 11px; font-weight: 600; letter-spacing: 0; text-transform: none; }
    .meta { flex: 0 0 42%; min-width: 220px; text-align: right; }
    .meta h1 { margin: 0; color: #344054; font-size: 17px; letter-spacing: .08em; }
    .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 24px; margin: 18px 0 22px; padding: 10px 14px; border: 1px solid #d0d5dd; border-radius: 6px; background: #f9fafb; }
    .fact { display: grid; grid-template-columns: 105px minmax(0, 1fr); gap: 10px; min-width: 0; padding: 6px 0; color: #101828; font-size: 10px; overflow-wrap: anywhere; }
    .fact .label { color: #555; }
    .fact strong { font-weight: 700; }
    h2 { margin: 20px 0 8px; color: #344054; font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th { border: 1px solid #d8d8d8; background: #f2f2f2; color: #555; text-align: left; font-weight: 700; }
    th, td { border: 1px solid #d8d8d8; padding: 8px 9px; font-size: 9px; }
    td { color: #111; overflow-wrap: anywhere; }
    th:nth-child(1) { width: 7%; }
    th:nth-child(2) { width: 35%; }
    th:nth-child(3) { width: 28%; }
    th:nth-child(4), th:nth-child(5) { width: 15%; }
    .numeric { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .totals { width: 350px; max-width: 100%; margin: 14px 0 0 auto; }
    .total-row { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; color: #555; font-size: 10px; }
    .grand { color: #111; font-size: 12px; font-weight: 700; }
    .issued-stamp { display: block; width: 74px; height: 74px; margin: 0 auto 4px; transform: rotate(-8deg); }
    .closing { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-top: 24px; break-inside: avoid; }
    .customer-details { flex: 1 1 auto; min-width: 0; padding: 12px 14px; border: 1px solid #d0d5dd; border-radius: 6px; }
    .customer-details h2 { margin: 0 0 10px; }
    .detail-item { display: flex; gap: 8px; min-width: 0; color: #101828; font-size: 10px; overflow-wrap: anywhere; }
    .party-profile h3 { margin: 0 0 8px; color: #101828; font-size: 11px; }
    .party-profile + .party-profile { margin-top: 12px; padding-top: 12px; border-top: 1px solid #e4e7ec; }
    .party-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 16px; }
    .party-fact { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 6px; min-width: 0; overflow-wrap: anywhere; }
    .party-addresses { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin-top: 10px; }
    .party-address { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
    .party-address .label { color: #555; }
    .signature { flex: 0 0 150px; padding-top: 12px; text-align: center; }
    .signature-name { margin-top: 4px; font-size: 10px; font-weight: 700; }
    .footer { position: fixed; bottom: 0; left: 0; right: 0; color: #111; font-size: 8px; }
    @media print { tr, .closing { break-inside: avoid; } }
  </style></head><body>
  <header class="header">
    <div class="seller">
      ${sellerLogo ? `<img class="logo" src="${escapeHtml(sellerLogo)}" alt="">` : ""}
      <strong class="seller-name">${escapeHtml(sellerName)}</strong>
      ${tradeName && tradeName !== sellerName ? `<div class="trade-name">Trading as ${escapeHtml(tradeName)}</div>` : ""}
      ${sellerAddressLines.length ? `<div class="address">${sellerAddressLines.map(escapeHtml).join("<br>")}</div>` : ""}
      ${sellerFactsHtml ? `<div class="legal-facts">${sellerFactsHtml}</div>` : ""}
    </div>
    <div class="meta">
      <h1>JOURNAL VOUCHER</h1>
    </div>
  </header>
  <section class="facts">${metadataHtml}</section>
  <h2>Journal Entries</h2>
  <table>
      <thead><tr><th>Line</th><th>Party / Company</th><th>Description</th><th class="numeric">Debit</th><th class="numeric">Credit</th></tr></thead>
      <tbody>${rows}</tbody>
  </table>
  <section class="totals">
    <div class="total-row"><span>Total Debit</span><strong>${rupee(debitTotal)}</strong></div>
    <div class="total-row"><span>Total Credit</span><strong>${rupee(creditTotal)}</strong></div>
    <div class="total-row grand"><span>Voucher Amount</span><strong>${rupee(debitTotal)}</strong></div>
  </section>
  <section class="closing">
    <div class="customer-details"><h2>Party Details:</h2>${partyDetailsHtml}</div>
    <div class="signature">${issuedStamp}<div class="signature-name">Authorized Signatory</div></div>
  </section>
  <footer class="footer">This is a computer generated document and requires no signature.</footer>
  </body></html>`;
}

export function buildReceiptPdfHtml(
  input: unknown,
  sellerResponse: unknown,
  companyId: string,
): string {
  const root = record(input) ?? {};
  const payment = record(root.payment) ?? root;
  const seller = mergeNonEmpty(
    sellerSettingsRecord(sellerResponse),
    record(root.seller),
  );
  const party = record(payment.party) ?? {};
  const allocations = Array.isArray(payment.allocations)
    ? payment.allocations.map((item) => record(item) ?? {})
    : [];
  const received = payment.amount;
  const canSumAllocations = allocations.every(
    (allocation) =>
      typeof allocation.amount === "string" ||
      typeof allocation.amount === "number",
  );
  const allocated =
    payment.allocated_amount ??
    (canSumAllocations
      ? addMoney(...allocations.map((allocation) => String(allocation.amount)))
      : undefined);
  const advance =
    payment.unallocated_amount ??
    (typeof received === "string" || typeof received === "number"
      ? allocated === undefined
        ? undefined
        : subtractMoney(String(received), String(allocated))
      : undefined);
  const sellerName =
    text(
      seller.legal_name,
      seller.company_name,
      seller.name,
      seller.trade_name,
    ) ?? companyId;
  const tradeName = text(seller.trade_name);
  const sellerAddressLines = addressLines(seller.address);
  if (typeof seller.address === "string" || !seller.address) {
    const region = [text(seller.state_code), text(seller.postal_code)]
      .filter(Boolean)
      .join(" ");
    if (region) sellerAddressLines.push(region);
  }
  const sellerFacts: Array<[string, string | undefined]> = [
    ["GSTIN", text(seller.gstin)],
    ["PAN", text(seller.pan)],
    ["Company code", text(seller.company_code)],
    ["Email", text(seller.email)],
    ["Phone", text(seller.phone, seller.mobile)],
    ["Website", text(seller.website)],
  ];
  const sellerFactsHtml = sellerFacts
    .filter((fact): fact is [string, string] => Boolean(fact[1]))
    .map(
      ([label, value]) =>
        `<div class="legal-fact"><span class="label">${label}</span>${escapeHtml(value)}</div>`,
    )
    .join("");
  const number =
    text(payment.number, payment.payment_number) ??
    `Receipt ${payment.id ?? ""}`;
  const paymentStatus = text(payment.status);
  const isPaid = ["paid", "posted"].includes(
    paymentStatus?.trim().toLowerCase() ?? "",
  );
  const statusLabel = isPaid
    ? "Paid"
    : (paymentStatus?.replace(/[_-]+/g, " ") ?? "Status unavailable");
  const paidStamp = isPaid
    ? `<svg class="paid-stamp" viewBox="0 0 128 128" role="img" aria-label="Paid stamp"><circle cx="64" cy="64" r="57" fill="#ecfdf3" stroke="#12b76a" stroke-width="4"/><circle cx="64" cy="64" r="49" fill="none" stroke="#12b76a" stroke-width="1.5" stroke-dasharray="3 3"/><path d="m38 64 17 17 36-38" fill="none" stroke="#039855" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><text x="64" y="106" fill="#067647" font-family="Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="2" text-anchor="middle">PAID</text></svg>`
    : "";
  const mismatch =
    typeof received === "string" || typeof received === "number"
      ? allocated === undefined ||
        (advance !== undefined &&
          compareMoney(
            addMoney(String(allocated), String(advance)),
            String(received),
          ) !== 0)
      : false;
  const logo = text(seller.logo_data_uri);
  const rows = allocations
    .map((allocation) => {
      const invoice =
        record(allocation.document) ??
        record(allocation.invoice) ??
        record(allocation.sales_document) ??
        {};
      const invoiceNumber =
        text(
          allocation.document_number,
          allocation.invoice_number,
          allocation.number,
          invoice.document_number,
          invoice.invoice_number,
          invoice.number,
        ) ??
        text(
          allocation.document_id,
          allocation.invoice_id,
          invoice.id,
          invoice.document_id,
        ) ??
        "Invoice reference unavailable";
      const applied =
        typeof allocation.amount === "string" ||
        typeof allocation.amount === "number"
          ? money(allocation.amount)
          : "Unavailable";
      return `<tr><td>${escapeHtml(invoiceNumber)}</td><td class="numeric">${applied}</td></tr>`;
    })
    .join("");
  const partyName =
    text(party.display_name, party.name, party.legal_name) ??
    (typeof payment.party_id === "string" ||
    typeof payment.party_id === "number"
      ? `Customer ${payment.party_id}`
      : "Unavailable");
  const partyAddresses = Array.isArray(party.addresses)
    ? party.addresses.map((address) => record(address) ?? {})
    : [];
  const billingAddress =
    party.billing_address ??
    party.address ??
    partyAddresses.find((address) => address.type === "billing");
  const shippingAddress =
    party.shipping_address ??
    partyAddresses.find((address) => address.type === "shipping");
  const customerAddressHtml = (label: string, value: unknown): string => {
    const lines = addressLines(value);
    const country = text(record(value)?.country);
    if (country && !lines.includes(country)) lines.push(country);
    if (lines.length === 0) return "";
    return `<div class="customer-detail"><span class="label">${escapeHtml(label)}</span><div class="customer-address">${lines.map(escapeHtml).join("<br>")}</div></div>`;
  };
  const customerDetailsHtml = [
    `<div class="customer-detail"><span class="label">Customer</span>${escapeHtml(partyName)}</div>`,
    ...(text(party.legal_name) && text(party.legal_name) !== partyName
      ? [
          `<div class="customer-detail"><span class="label">Legal name</span>${escapeHtml(party.legal_name)}</div>`,
        ]
      : []),
    ...[
      ["GSTIN", text(party.gstin)],
      ["Email", text(party.email)],
      ["Phone", text(party.phone, party.mobile)],
      ["State", text(party.state_name, party.state_code)],
    ]
      .filter((detail): detail is [string, string] => Boolean(detail[1]))
      .map(
        ([label, value]) =>
          `<div class="customer-detail"><span class="label">${escapeHtml(label)}</span>${escapeHtml(value)}</div>`,
      ),
    customerAddressHtml("Billing address", billingAddress),
    customerAddressHtml("Shipping address", shippingAddress),
  ]
    .filter(Boolean)
    .join("");
  const method = text(payment.payment_method, payment.method) ?? "Unavailable";
  const reference = text(payment.reference) ?? "—";
  const receivedText =
    typeof received === "string" || typeof received === "number"
      ? money(received)
      : "Unavailable";
  const allocatedText =
    typeof allocated === "string" || typeof allocated === "number"
      ? money(allocated)
      : "Unavailable";
  const advanceText =
    typeof advance === "string" || typeof advance === "number"
      ? money(advance)
      : "Unavailable";

  return `<!doctype html>
  <html><head><meta charset="utf-8"><title>${escapeHtml(pdfFilenameBase(number, "receipt"))}</title>
  <style>
    @page { size: A4; margin: 15mm 15mm 20mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #101828; font: 11px/1.45 Calibri, "Segoe UI", Arial, sans-serif; }
    .header { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; border-bottom: 2px solid #2939b8; padding-bottom: 16px; }
    .seller { flex: 1 1 60%; min-width: 0; line-height: 1.5; }
    .logo { display: block; max-width: 170px; max-height: 48px; object-fit: contain; margin-bottom: 8px; }
    .seller-name { display: block; color: #101828; font-size: 16px; line-height: 1.3; }
    .trade-name, .address { margin-top: 4px; color: #475467; font-size: 10px; }
    .address { white-space: pre-line; }
    .legal-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px 14px; margin-top: 10px; }
    .legal-fact { min-width: 0; overflow-wrap: anywhere; color: #344054; font-size: 9px; }
    .label { display: block; margin-bottom: 3px; color: #667085; font-size: 8px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
    .meta { flex: 0 0 36%; min-width: 190px; text-align: right; line-height: 1.7; }
    .meta-heading { display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-bottom: 7px; }
    h1 { margin: 0; color: #2939b8; font-size: 22px; }
    .paid-stamp { display: block; flex: 0 0 auto; width: 48px; height: 48px; transform: rotate(9deg); }
    .receipt-status { display: inline-block; padding: 1px 8px; border-radius: 999px; background: #ecfdf3; color: #067647; font-weight: 700; }
    .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 24px; margin-top: 18px; }
    .fact { min-width: 0; border-bottom: 1px solid #e1e5ed; padding: 9px 0; color: #101828; overflow-wrap: anywhere; }
    .customer-details { margin-top: 16px; padding: 14px 16px; border: 1px solid #d5dcf2; border-radius: 6px; background: #f8faff; }
    .customer-details h2 { margin: 0 0 12px; }
    .customer-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 22px; }
    .customer-detail { min-width: 0; color: #101828; font-size: 10px; overflow-wrap: anywhere; }
    .customer-address { line-height: 1.45; }
    h2 { margin: 22px 0 10px; color: #101828; font-size: 15px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 10px; }
    th { background: #eef2ff; color: #2939b8; text-align: left; }
    th, td { border: 1px solid #d8dde6; padding: 9px; }
    .numeric { text-align: right; white-space: nowrap; }
    .totals { width: 350px; max-width: 100%; margin: 18px 0 0 auto; }
    .total-row { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; color: #475467; font-size: 10px; }
    .grand { margin-top: 4px; border-top: 2px solid #2939b8; border-radius: 0 0 4px 4px; background: #f6f7ff; color: #101828; font-size: 14px; font-weight: 700; padding: 10px 12px; }
    .grand strong { display: flex; align-items: center; justify-content: flex-end; gap: 8px; font-size: 18px; }
    .warning { margin-top: 16px; padding: 10px; border: 1px solid #d88a13; color: #754400; }
    .footer { position: fixed; bottom: 0; left: 0; right: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid #d8dde6; padding-top: 7px; color: #667085; font-size: 8px; }
    .powered { display: flex; align-items: center; gap: 8px; color: #344054; text-align: right; }
    .powered-logo { display: block; width: 112px; max-height: 24px; object-fit: contain; }
  </style></head><body>
  <header class="header">
    <div class="seller">
      ${logo ? `<img class="logo" src="${escapeHtml(logo)}" alt="">` : ""}
      <strong class="seller-name">${escapeHtml(sellerName)}</strong>
      ${tradeName && tradeName !== sellerName ? `<div class="trade-name">Trading as ${escapeHtml(tradeName)}</div>` : ""}
      ${sellerAddressLines.length ? `<div class="address">${sellerAddressLines.map(escapeHtml).join("<br>")}</div>` : ""}
      ${sellerFactsHtml ? `<div class="legal-facts">${sellerFactsHtml}</div>` : ""}
    </div>
    <div class="meta">
      <div class="meta-heading"><h1>PAYMENT RECEIPT</h1></div>
      <strong>${escapeHtml(number)}</strong><br>
      ${escapeHtml(dateText(payment.payment_date ?? payment.date))}<br>
      <span class="receipt-status">${escapeHtml(statusLabel)}</span>
    </div>
  </header>
  <section class="customer-details">
    <h2>Customer details</h2>
    <div class="customer-grid">${customerDetailsHtml}</div>
  </section>
  <section class="facts">
    <div class="fact"><span class="label">Payment method</span>${escapeHtml(method)}</div>
    <div class="fact"><span class="label">Reference</span>${escapeHtml(reference)}</div>
    <div class="fact"><span class="label">Deposit account</span>${escapeHtml(text(record(payment.account)?.name) ?? "Unavailable")}</div>
  </section>
  <h2>Invoice allocations</h2>
  <table><thead><tr><th>Invoice</th><th class="numeric">Amount applied</th></tr></thead>
  <tbody>${rows || `<tr><td colspan="2">${escapeHtml("No invoices allocated; receipt held as customer advance.")}</td></tr>`}</tbody></table>
  <section class="totals">
    <div class="total-row"><span>Allocated</span><strong>${allocatedText}</strong></div>
    <div class="total-row"><span>Advance</span><strong>${advanceText}</strong></div>
    <div class="total-row grand"><span>Amount received</span><strong>${receivedText}${paidStamp}</strong></div>
  </section>
  ${mismatch ? `<p class="warning">Receipt totals do not reconcile. Verify the issued receipt details.</p>` : ""}
  <footer class="footer">
    <span>This is a computer-generated receipt.</span>
    <span class="powered">Powered by <img class="powered-logo" src="/centrica-one-logo.png" alt="Centrica One"></span>
  </footer>
  </body></html>`;
}

async function waitForImage(image: HTMLImageElement): Promise<void> {
  const loaded = () => {
    if (image.naturalWidth <= 0 && image.style) image.style.display = "none";
  };
  if (image.complete) {
    loaded();
    return;
  }
  await new Promise<void>((resolve, reject) => {
    image.addEventListener(
      "load",
      () => {
        try {
          loaded();
          resolve();
        } catch (error) {
          reject(error);
        }
      },
      { once: true },
    );
    image.addEventListener(
      "error",
      () => {
        if (image.style) image.style.display = "none";
        resolve();
      },
      { once: true },
    );
    if (image.complete) {
      try {
        loaded();
        resolve();
      } catch (error) {
        reject(error);
      }
    }
  });
}

async function printWhenReady(target: Window | null): Promise<void> {
  if (!target) throw new Error("The PDF print frame could not be opened.");
  if (target.document.fonts) await target.document.fonts.ready;
  await Promise.all(Array.from(target.document.images ?? []).map(waitForImage));
  target.print();
}

export async function printFrontendDocument(
  input: unknown,
  sellerResponse: unknown,
  companyId: string,
): Promise<void> {
  const html = isJournal(record(input) ?? {})
    ? buildJournalVoucherPdfHtml(input, sellerResponse, companyId)
    : await buildFrontendDocumentPdfHtml(input, sellerResponse, companyId);
  await printHtmlDocument(html);
}

export async function generateFrontendPdfBlob(html: string): Promise<Blob> {
  const parsedDocument = new DOMParser().parseFromString(html, "text/html");
  const styles = Array.from(parsedDocument.querySelectorAll("style")).map(
    (style) => style.textContent ?? "",
  );
  const rootId = `frontend-pdf-${++pdfGenerationSequence}`;
  const rootSelector = `#${rootId}`;
  const source = window.document.createElement("div");
  source.id = rootId;
  source.innerHTML = parsedDocument.body.innerHTML;
  const styleElement = window.document.createElement("style");
  styleElement.textContent = styles
    .map((css) => scopePdfStyles(css, rootSelector))
    .join("\n");
  const margin = pdfPageMargins(styles);
  const { default: html2pdf } = await import("html2pdf.js");
  window.document.head.append(styleElement);
  try {
    if (window.document.fonts) await window.document.fonts.ready;
    await Promise.all(
      Array.from(source.querySelectorAll("img")).map(waitForImage),
    );
    const blob = await html2pdf()
      .set({
        margin,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      })
      .from(source)
      .outputPdf("blob");
    if (!(blob instanceof Blob) || blob.size === 0) {
      throw new Error("The generated PDF is empty.");
    }
    return blob;
  } finally {
    styleElement.remove();
  }
}

let pdfGenerationSequence = 0;

function scopePdfStyles(cssText: string, rootSelector: string): string {
  const parserStyle = window.document.createElement("style");
  parserStyle.textContent = cssText;
  window.document.head.append(parserStyle);
  try {
    const rules = parserStyle.sheet?.cssRules;
    if (!rules) throw new Error("Could not read the PDF document styles.");
    return Array.from(rules)
      .map((rule) => scopePdfRule(rule, rootSelector))
      .join("\n");
  } finally {
    parserStyle.remove();
  }
}

function scopePdfRule(rule: CSSRule, rootSelector: string): string {
  if (rule.cssText.trimStart().startsWith("@page")) return rule.cssText;
  if (rule.type === CSSRule.STYLE_RULE) {
    const styleRule = rule as CSSStyleRule;
    const selectors = styleRule.selectorText
      .split(",")
      .map((selector) => scopePdfSelector(selector, rootSelector));
    return `${selectors.join(", ")} { ${styleRule.style.cssText} }`;
  }
  if ("cssRules" in rule) {
    const groupingRule = rule as CSSGroupingRule;
    const prelude = rule.cssText.slice(0, rule.cssText.indexOf("{"));
    const nestedRules = Array.from(groupingRule.cssRules)
      .map((nestedRule) => scopePdfRule(nestedRule, rootSelector))
      .join("\n");
    return `${prelude}{${nestedRules}}`;
  }
  return rule.cssText;
}

function scopePdfSelector(selector: string, rootSelector: string): string {
  const trimmed = selector.trim();
  if (trimmed === "*") return `${rootSelector}, ${rootSelector} *`;
  if (trimmed === ":root") return rootSelector;
  if (trimmed.startsWith(":root ")) {
    return `${rootSelector} ${trimmed.slice(":root ".length)}`;
  }
  const rootElement = /^(html|body)\b/i.exec(trimmed);
  if (rootElement) {
    const remainder = trimmed.slice(rootElement[0].length).trimStart();
    return remainder ? `${rootSelector} ${remainder}` : rootSelector;
  }
  return `${rootSelector} ${trimmed}`;
}

function pdfPageMargins(
  styles: string[],
): number | [number, number, number, number] {
  const defaultPage = styles.join("\n").match(/@page\s*\{([^}]*)\}/i)?.[1];
  const value = defaultPage?.match(/(?:^|;)\s*margin\s*:\s*([^;]+)/i)?.[1];
  if (!value) return 0;
  const margins = value.trim().split(/\s+/).map(cssLengthToMillimeters);
  const [top, right = top, bottom = top, left = right] = margins;
  const result: [number, number, number, number] = [top, right, bottom, left];
  return result;
}

function cssLengthToMillimeters(value: string): number {
  const match = /^(-?(?:\d+(?:\.\d*)?|\.\d+))(mm|cm|in|pt|px)?$/i.exec(value);
  if (!match) throw new Error(`Unsupported PDF page margin: ${value}`);
  const amount = Number(match[1]);
  switch (match[2]?.toLowerCase()) {
    case "cm":
      return amount * 10;
    case "in":
      return amount * 25.4;
    case "pt":
      return (amount * 25.4) / 72;
    case "px":
      return (amount * 25.4) / 96;
    default:
      return amount;
  }
}

export function downloadFrontendPdf(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function printHtmlDocument(html: string): Promise<void> {
  const frame = window.document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.width = "1px";
  frame.style.height = "1px";
  frame.style.opacity = "0";
  const loaded = new Promise<void>((resolve, reject) => {
    frame.addEventListener("load", () => resolve(), { once: true });
    frame.addEventListener(
      "error",
      () => reject(new Error("The PDF print frame failed to load.")),
      { once: true },
    );
  });
  frame.srcdoc = html;
  window.document.body.appendChild(frame);
  const printWindow = frame.contentWindow;
  printWindow?.addEventListener("afterprint", () => frame.remove(), {
    once: true,
  });
  try {
    await loaded;
    await printWhenReady(printWindow);
  } catch (error) {
    frame.remove();
    throw error;
  }
}
