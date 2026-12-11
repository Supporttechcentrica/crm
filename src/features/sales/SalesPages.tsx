import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError, apiRequest } from "../../shared/api/httpClient";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import {
  addMoney,
  compareMoney,
  formatIndianRupees,
  subtractMoney,
} from "../../shared/lib/money";
import {
  formatFinanceDateTime,
  formatFinanceTableDate,
} from "../../shared/lib/dateTime";
import { can, type Permission } from "../../shared/permissions";
import { MockModeBanner } from "../masters/MockModeBanner";
import { PartyCreateDrawer } from "../masters/PartyPages";
import { getFinancialYearsDataSource } from "../admin/financialYearsDataSource";
import {
  getPaymentDataSource,
  type OutstandingRow,
} from "../payments/paymentDataSource";
import { ReceiptFormPage } from "../payments/ReceiptsPages";
import { getPartyDataSource, getStates } from "../masters/partyDataSource";
import {
  getReferenceDataSource,
  type TaxRate,
} from "../masters/referenceDataSource";
import {
  getProductDataSource,
  type ProductListItem,
} from "../masters/productDataSource";
import type { Party } from "../masters/types";
import {
  getSalesDataSource,
  newIdempotencyKey,
  salesDocumentUpdatedEventName,
  type SalesCreateInput,
  type SalesDocument,
  type SalesIssueResult,
  type SalesShare,
  type SalesTcsPreview,
  type SalesTcsPreviewInput,
  type SalesTdsPreview,
  type SalesTdsPreviewInput,
  type SalesVariant,
} from "./salesDataSource";
import {
  copyLabelForType,
  copyTypeForLabel,
  documentTypeLabel,
  estimateLines,
  estimateSalesAmounts,
} from "./salesLogic";
import {
  buildConversionPayload,
  conversionSourceQuantity,
  validConversionQuantity,
  validSalesConversionTargets,
} from "./salesConversionLogic";
import {
  isSalesDocumentCreationType,
  salesDocumentCreationTypes,
} from "./salesSchemas";
import {
  isValidEmail,
  isValidPhone,
  isValidWhatsAppUrl,
  maskOutputRecipient,
} from "./salesOutputLogic";
import {
  buildFrontendDocumentPdfHtml,
  generateFrontendPdfBlob,
  pdfFilename,
  printFrontendDocument,
  printHtmlDocument,
} from "./frontendPdf";
import { uploadGeneratedPdf } from "./pdfUpload";
import { FinancePagination } from "../../shared/components/FinancePagination";
import "./invoice.css";
import "./sales.css";
import "./sales-redesign.css";
import "../../shared/styles/financeTables.css";

type Props = {
  permissions: Permission[];
  companyId: string;
  role?: string | null;
};
type TrackingMode = "none" | "batch" | "serial";
type LineDraft = {
  product_id: string;
  variant_id: string;
  manual_item: boolean;
  item_name: string;
  hsn_sac_code: string;
  tax_rate: string;
  tracking_mode: TrackingMode;
  description: string;
  quantity: string;
  unit_price: string;
  tax_inclusive: boolean;
  discount_percent: string;
  tax_rate_id: string;
  cess_rate_id: string;
  batch_number: string;
  expiry_date: string;
  serial_numbers: string;
};

const emptyLine: LineDraft = {
  product_id: "",
  variant_id: "",
  manual_item: false,
  item_name: "",
  hsn_sac_code: "",
  tax_rate: "",
  tracking_mode: "none",
  description: "",
  quantity: "1.000",
  unit_price: "0.00",
  tax_inclusive: false,
  discount_percent: "0.00",
  tax_rate_id: "",
  cess_rate_id: "",
  batch_number: "",
  expiry_date: "",
  serial_numbers: "",
};

function taxRateIdForLine(line: LineDraft, gstRates: TaxRate[]): string {
  if (line.tax_rate_id) return line.tax_rate_id;
  if (!line.tax_rate) return "";
  const numericRate = Number(line.tax_rate);
  if (!Number.isFinite(numericRate)) return "";
  const matches = gstRates.filter((rate) => Number(rate.rate) === numericRate);
  return matches.length === 1 ? matches[0].id : "";
}

function manualLineInput(line: LineDraft, gstRates: TaxRate[]) {
  const taxRateId = taxRateIdForLine(line, gstRates);
  return {
    item_name: line.item_name.trim(),
    ...(line.hsn_sac_code.trim()
      ? { hsn_sac_code: line.hsn_sac_code.trim() }
      : {}),
    quantity: line.quantity,
    unit_price: line.unit_price,
    tax_inclusive: line.tax_inclusive,
    ...(line.description ? { description: line.description } : {}),
    ...(line.discount_percent
      ? { discount_percent: line.discount_percent }
      : {}),
    ...(taxRateId ? { tax_rate_id: taxRateId } : {}),
    ...(line.cess_rate_id ? { cess_rate_id: line.cess_rate_id } : {}),
  };
}

type InvoiceSummaryRow = {
  label: string;
  value: string;
  isText?: boolean;
};

type InvoiceSummaryRowCandidate = {
  label: string;
  value: string | null | undefined;
  isText?: boolean;
  showWhenZero?: boolean;
};

function invoiceSummary(document?: SalesDocument | null): {
  rows: InvoiceSummaryRow[];
  grandTotal: string | undefined;
} {
  const lines = document?.lines ?? [];
  const lineEstimate = estimateLines(
    lines.map((line) => ({
      quantity: line.quantity ?? "0",
      unit_price: line.unit_price ?? "0",
      discount_percent: line.discount_percent ?? "0",
    })),
  );
  const serverDiscountTotal = document?.totals?.discount_total;
  const discountTotal =
    typeof serverDiscountTotal === "string" &&
    compareMoney(serverDiscountTotal, "0.00") !== 0
      ? serverDiscountTotal
      : lineEstimate.discount_total;
  const discountRates = [
    ...new Set(
      lines
        .map((line) => Number(line.discount_percent ?? "0"))
        .filter((rate) => Number.isFinite(rate) && rate > 0)
        .map(String),
    ),
  ];
  const discountPercentage =
    discountRates.length === 1
      ? `${discountRates[0]}%`
      : discountRates.length > 1
        ? "Varies by item"
        : undefined;
  const taxableValue =
    document?.totals?.taxable_value ?? document?.totals?.subtotal;
  const estimatedLineTaxTotal = addMoney(
    ...lines.map((line) =>
      typeof line.tax_amount === "string"
        ? line.tax_amount
        : addMoney(
            line.cgst_amount ?? "0",
            line.sgst_amount ?? "0",
            line.igst_amount ?? "0",
            line.cess_amount ?? "0",
          ),
    ),
  );
  const taxComponents = [
    document?.totals?.cgst_amount,
    document?.totals?.sgst_amount,
    document?.totals?.igst_amount,
    document?.totals?.cess_amount,
  ];
  const hasServerTaxComponents = taxComponents.some(
    (value) => typeof value === "string",
  );
  const hasLineTaxData = lines.some((line) =>
    [
      line.tax_amount,
      line.cgst_amount,
      line.sgst_amount,
      line.igst_amount,
      line.cess_amount,
    ].some((value) => typeof value === "string"),
  );
  const hasTaxAmount =
    typeof document?.totals?.tax_total === "string" ||
    hasServerTaxComponents ||
    hasLineTaxData;
  const taxAmount =
    typeof document?.totals?.tax_total === "string"
      ? document.totals.tax_total
      : hasServerTaxComponents
        ? addMoney(
            ...taxComponents.map((value) =>
              typeof value === "string" ? value : "0",
            ),
          )
        : estimatedLineTaxTotal;
  const candidates: InvoiceSummaryRowCandidate[] = [
    { label: "Subtotal before discount", value: lineEstimate.subtotal },
    { label: "Discount", value: discountTotal },
    ...(discountPercentage
      ? [{ label: "Discount %", value: discountPercentage, isText: true }]
      : []),
    { label: "Taxable value", value: taxableValue },
    { label: "Tax amount", value: taxAmount, showWhenZero: hasTaxAmount },
    { label: "CGST", value: document?.totals?.cgst_amount },
    { label: "SGST", value: document?.totals?.sgst_amount },
    { label: "IGST", value: document?.totals?.igst_amount },
    { label: "Cess", value: document?.totals?.cess_amount },
    { label: "TDS", value: document?.totals?.tds_amount },
    { label: "TCS", value: document?.totals?.tcs_amount },
    { label: "Round-off", value: document?.totals?.round_off },
  ];
  const rows = candidates
    .filter(
      (row): row is InvoiceSummaryRowCandidate & { value: string } =>
        typeof row.value === "string" &&
        row.value.trim() !== "" &&
        (row.isText === true ||
          row.showWhenZero === true ||
          compareMoney(row.value, "0.00") !== 0),
    )
    .map(({ label, value, isText }) => ({
      label,
      value,
      ...(isText ? { isText } : {}),
    }));

  return {
    rows,
    grandTotal:
      document?.totals?.grand_total ?? document?.totals?.total ?? undefined,
  };
}

const noProducts: ProductListItem[] = [];
const noVariants: Record<string, SalesVariant[]> = {};
const noTaxRates: TaxRate[] = [];

function objectRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function responseRecord(value: unknown): Record<string, unknown> {
  let current = objectRecord(value) ?? {};
  for (let depth = 0; depth < 3; depth += 1) {
    const nested = objectRecord(current.data) ?? objectRecord(current.company);
    if (!nested) break;
    current = nested;
  }
  return current;
}

function mergeAvailableRecords(
  ...sources: Array<Record<string, unknown> | undefined>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const source of sources) {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (value !== null && value !== undefined && value !== "") {
        result[key] = value;
      }
    }
  }
  return result;
}

function enrichInvoicePdfInput(
  document: SalesDocument,
  companyResponse: unknown,
  sellerResponse: unknown,
  partyResponse: Party | undefined,
  states: Array<{ code: string; name: string }>,
): Record<string, unknown> {
  const company = responseRecord(companyResponse);
  const sellerSettings = responseRecord(sellerResponse);
  const seller = mergeAvailableRecords(company, sellerSettings);
  const companyName =
    seller.company_name ??
    seller.name ??
    company.legal_name ??
    company.trade_name;
  if (typeof companyName === "string" && companyName.trim()) {
    seller.company_name = companyName;
  }

  const stateNames = new Map(
    states.map((state) => [state.code, state.name.toUpperCase()]),
  );
  const enrichAddress = (value: unknown) => {
    const address = objectRecord(value);
    if (!address) return value;
    const stateCode = String(address.state_code ?? "");
    const stateName =
      typeof address.state_name === "string" && address.state_name.trim()
        ? address.state_name.toUpperCase()
        : stateNames.get(stateCode);
    return {
      ...address,
      ...(stateName ? { state_name: stateName } : {}),
    };
  };
  if (typeof seller.address === "string") {
    const stateCode = String(seller.state_code ?? "");
    seller.address = {
      address_line1: seller.address,
      ...(seller.city ? { city: seller.city } : {}),
      ...(stateCode ? { state_code: stateCode } : {}),
      ...(stateNames.has(stateCode)
        ? { state_name: stateNames.get(stateCode) }
        : {}),
      ...(seller.postal_code ? { postal_code: seller.postal_code } : {}),
    };
  } else if (seller.address) {
    seller.address = enrichAddress(seller.address);
  } else {
    const stateCode = String(seller.state_code ?? "");
    const stateName = stateNames.get(stateCode);
    if (stateName) seller.state_name = stateName;
  }

  const snapshot = objectRecord(document.party);
  const party = mergeAvailableRecords(objectRecord(partyResponse), snapshot);
  const snapshotAddresses = Array.isArray(snapshot?.addresses)
    ? snapshot.addresses
    : [];
  const partyAddresses = Array.isArray(partyResponse?.addresses)
    ? partyResponse.addresses
    : [];
  const addresses = (
    snapshotAddresses.length > 0 ? snapshotAddresses : partyAddresses
  ).map(enrichAddress);
  const billingAddress =
    enrichAddress(snapshot?.billing_address) ??
    addresses.find((address) => objectRecord(address)?.type === "billing");
  const shippingAddress =
    enrichAddress(snapshot?.shipping_address) ??
    addresses.find((address) => objectRecord(address)?.type === "shipping");
  const placeCode = String(
    document.place_of_supply ?? party.state_code ?? "",
  ).trim();
  const placeName = stateNames.get(placeCode);
  party.addresses = addresses;
  if (billingAddress) party.billing_address = billingAddress;
  if (shippingAddress) party.shipping_address = shippingAddress;
  if (placeCode) {
    party.place_of_supply = {
      state_code: placeCode,
      ...(placeName ? { state_name: placeName } : {}),
    };
  }

  return { ...document, seller, customer: party };
}

async function loadSalesPdfContext(
  document: SalesDocument,
  companyId: string,
): Promise<{ pdfInput: Record<string, unknown>; seller: unknown }> {
  const [company, seller, partySource, states] = await Promise.all([
    apiRequest<unknown>("/api/v1/company", {
      scope: "company",
      companyId,
    }),
    apiRequest<unknown>("/api/v1/company/seller-settings", {
      scope: "company",
      companyId,
    }),
    getPartyDataSource(),
    getStates(),
  ]);
  const party = await partySource.get(
    companyId,
    document.party_id,
    undefined,
    "customer",
  );
  return {
    pdfInput: enrichInvoicePdfInput(document, company, seller, party, states),
    seller,
  };
}

type IconName =
  | "plus"
  | "download"
  | "mail"
  | "chat"
  | "share"
  | "edit"
  | "back"
  | "trash"
  | "copy"
  | "file"
  | "check"
  | "convert"
  | "alert"
  | "chevron-left"
  | "chevron-right"
  | "chevron-down"
  | "info";

const iconPaths: Record<IconName, string> = {
  plus: "M12 5v14M5 12h14",
  download: "M12 3v12m0 0l-4-4m4 4l4-4M4 21h16",
  mail: "M4 6h16v12H4zM4 7l8 6 8-6",
  chat: "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z",
  share: "M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7M16 6l-4-4-4 4M12 2v13",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z",
  back: "M19 12H5m6-6l-6 6 6 6",
  trash: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  file: "M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M9 13h6M9 17h6",
  check: "M5 12l5 5 9-10",
  convert: "M7 7h11l-3-3m3 3l-3 3M17 17H6l3-3m-3 3l3 3",
  alert:
    "M12 9v4M12 17h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  "chevron-left": "M15 18l-6-6 6-6",
  "chevron-right": "M9 18l6-6-6-6",
  "chevron-down": "M6 9l6 6 6-6",
  info: "M12 8h.01M11 12h1v5h1M12 21a9 9 0 100-18 9 9 0 000 18z",
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="sx-icon"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

const MONTHS = [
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

function formatDisplayDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return value;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return (first + last).toUpperCase();
}

const typeTabs: Array<{ value: string; label: string }> = [
  { value: "all", label: "All Types" },
  { value: "sales_invoice", label: "Invoices" },
  { value: "sales_quote", label: "Quotes" },
  { value: "sales_proforma", label: "Proforma Invoices" },
  { value: "sales_order", label: "Sales Orders" },
];
const historyOnlyDocumentTypes = ["delivery_challan"];

function errorText(error: unknown): string {
  const message = getApiErrorMessage(
    error,
    "The request could not be completed.",
  );
  return error instanceof ApiError &&
    error.requestId &&
    !message.includes(`Request ID: ${error.requestId}`)
    ? `${message} Request ID: ${error.requestId}`
    : message;
}

type CancellationAttempt =
  | {
      status: "cancelled";
      document: SalesDocument;
      reconciled: boolean;
    }
  | {
      status: "failed";
      document: SalesDocument;
      message: string;
    }
  | {
      status: "unverified";
      message: string;
    };

function cancellationTarget(document: SalesDocument): string {
  const label =
    document.document_type === "sales_invoice"
      ? "invoice"
      : documentTypeLabel(document.document_type).toLowerCase();
  const number = document.document_number ?? document.number;
  return number ? `${label} ${number}` : `this ${label}`;
}

function CancellationConfirmationMessage({
  document,
}: {
  document: SalesDocument;
}) {
  const party = document.party?.display_name
    ? ` for ${document.party.display_name}`
    : "";
  return (
    <>
      This permanently cancels{" "}
      <strong className="sx-cancellation-target">
        {cancellationTarget(document)}
        {party}
      </strong>
      . Its number cannot be reused.
    </>
  );
}

function InvoiceIssuanceConfirmationMessage() {
  return (
    <span className="sx-invoice-issuance-message">
      Once issued, this invoice will receive a permanent invoice number, and the
      corresponding accounting entries will be Issued. The invoice will be
      locked against further editing.
      <br />
    </span>
  );
}

function SalesConfirmationDialog({
  title,
  description,
  cancelLabel,
  confirmLabel,
  busyLabel,
  destructive,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  busyLabel: string;
  destructive?: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="sx-modal-backdrop" role="presentation">
      <div
        className={`sx-modal${destructive ? " sx-modal--destructive" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sales-confirmation-title"
        aria-describedby="sales-confirmation-description"
      >
        <div className="sx-modal-head">
          <span className="sx-modal-icon">
            <Icon name={destructive ? "alert" : "info"} />
          </span>
          <div>
            <h2 id="sales-confirmation-title">{title}</h2>
            <p id="sales-confirmation-description" className="sx-muted-text">
              {description}
            </p>
          </div>
        </div>
        <div className="sx-modal-actions">
          <button
            type="button"
            className="sx-btn cancel-button"
            disabled={busy}
            autoFocus
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`sx-btn ${destructive ? "sx-btn-danger" : "sx-btn-primary"}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function cancellationSuccessMessage(
  document: SalesDocument,
  reconciled: boolean,
): string {
  const target = cancellationTarget(document);
  const sentenceTarget = target[0].toUpperCase() + target.slice(1);
  return reconciled
    ? `Cancellation confirmed. ${sentenceTarget} is now cancelled.`
    : `${sentenceTarget} cancelled successfully.`;
}

function cancellationFailureMessage(
  requestError: unknown,
  currentDocument?: SalesDocument,
  verificationError?: unknown,
): string {
  let guidance = "";
  if (requestError instanceof ApiError) {
    if (requestError.status === 403) {
      guidance = "You do not have permission to cancel this document.";
    } else if (requestError.status === 409) {
      guidance =
        "Cancellation is blocked by the document or accounting period.";
    } else if (requestError.status === 422) {
      guidance = "Cancellation did not meet validation rules.";
    } else if (requestError.status === 429) {
      guidance = `Cancellation is temporarily rate-limited.${requestError.retryAfterSeconds === undefined ? "" : ` Try again in ${requestError.retryAfterSeconds} seconds.`}`;
    } else if (
      requestError.kind === "network" ||
      requestError.kind === "timeout" ||
      requestError.kind === "parse"
    ) {
      guidance = "The cancellation response could not be confirmed.";
    }
  }

  const requestDetails = errorText(requestError);
  const prefix = guidance ? `${guidance} ` : "";
  if (currentDocument) {
    const status =
      currentDocument.status[0].toUpperCase() + currentDocument.status.slice(1);
    return `${prefix}${requestDetails} Latest server status: ${status}.`;
  }
  return `${prefix}${requestDetails} Latest status could not be verified${verificationError ? `: ${errorText(verificationError)}` : ""}. Check status before retrying.`;
}

async function cancelAndReconcile(
  cancel: () => Promise<SalesDocument>,
  getCurrent: () => Promise<SalesDocument>,
): Promise<CancellationAttempt> {
  try {
    return {
      status: "cancelled",
      document: await cancel(),
      reconciled: false,
    };
  } catch (requestError) {
    let currentDocument: SalesDocument;
    try {
      currentDocument = await getCurrent();
    } catch (verificationError) {
      return {
        status: "unverified",
        message: cancellationFailureMessage(
          requestError,
          undefined,
          verificationError,
        ),
      };
    }
    if (currentDocument.status === "cancelled") {
      return {
        status: "cancelled",
        document: currentDocument,
        reconciled: true,
      };
    }
    return {
      status: "failed",
      document: currentDocument,
      message: cancellationFailureMessage(requestError, currentDocument),
    };
  }
}

type IssueAttempt =
  | { status: "issued"; document: SalesDocument }
  | {
      status: "pending";
      document: SalesDocument;
      approvalId?: string;
    }
  | {
      status: "unconfirmed";
      requestError: unknown;
      currentDocument?: SalesDocument;
      verificationError?: unknown;
    };

async function issueAndReconcile(
  issue: () => Promise<SalesIssueResult>,
  getCurrent: (signal?: AbortSignal) => Promise<SalesDocument>,
): Promise<IssueAttempt> {
  const issueRequest = Promise.resolve()
    .then(issue)
    .then(
      (result) => ({ status: "response" as const, result }),
      (requestError: unknown) => ({ status: "error" as const, requestError }),
    );
  const fromResponse = (result: SalesIssueResult): IssueAttempt =>
    result.responseStatus === 200
      ? { status: "issued", document: result.document }
      : {
          status: "pending",
          document: result.document,
          approvalId: result.approval.id,
        };
  const reconcileError = async (
    requestError: unknown,
  ): Promise<IssueAttempt> => {
    try {
      const currentDocument = await getCurrent();
      if (currentDocument.status === "issued") {
        return { status: "issued", document: currentDocument };
      }
      if (
        currentDocument.status === "draft" &&
        currentDocument.approval_status === "pending"
      ) {
        return { status: "pending", document: currentDocument };
      }
      return {
        status: "unconfirmed",
        requestError,
        currentDocument,
      };
    } catch (verificationError) {
      return {
        status: "unconfirmed",
        requestError,
        verificationError,
      };
    }
  };

  while (true) {
    let pollTimer: number | undefined;
    const poll = new Promise<{ status: "poll" }>((resolve) => {
      pollTimer = window.setTimeout(() => resolve({ status: "poll" }), 2000);
    });
    const outcome = await Promise.race([issueRequest, poll]);
    if (pollTimer !== undefined) window.clearTimeout(pollTimer);
    if (outcome.status === "response") return fromResponse(outcome.result);
    if (outcome.status === "error") return reconcileError(outcome.requestError);

    const controller = new AbortController();
    const statusRequest = getCurrent(controller.signal).then(
      (document) => ({ status: "document" as const, document }),
      (error: unknown) => ({ status: "status-error" as const, error }),
    );
    const check = await Promise.race([issueRequest, statusRequest]);
    if (check.status === "response") {
      controller.abort();
      return fromResponse(check.result);
    }
    if (check.status === "error") {
      controller.abort();
      return reconcileError(check.requestError);
    }
    if (check.status === "document") {
      if (check.document.status === "issued")
        return { status: "issued", document: check.document };
      if (
        check.document.status === "draft" &&
        check.document.approval_status === "pending"
      ) {
        return { status: "pending", document: check.document };
      }
    }
  }
}

function issueOutcomeError(
  attempt: Extract<IssueAttempt, { status: "unconfirmed" }>,
) {
  const requestMessage = errorText(attempt.requestError);
  if (attempt.currentDocument) {
    const currentStatus =
      attempt.currentDocument.status[0].toUpperCase() +
      attempt.currentDocument.status.slice(1);
    return `The issue request could not be confirmed. Latest server status: ${currentStatus}. ${requestMessage}`;
  }
  return `The issue outcome could not be verified. ${requestMessage} ${attempt.verificationError ? `Status check failed: ${errorText(attempt.verificationError)}. ` : ""}Refresh this invoice and verify its status before trying again.`;
}

function issueNoticeFromState(state: unknown): string {
  if (
    state &&
    typeof state === "object" &&
    "issueNotice" in state &&
    typeof state.issueNotice === "string"
  ) {
    return state.issueNotice;
  }
  return "";
}

function expectsDirectIssue(role?: string | null): boolean {
  return role === "owner" || role === "admin";
}

const unexpectedApprovalForDirectIssuer =
  "The server routed an owner/admin issue request for approval. The invoice remains a draft; the backend must issue owner/admin requests directly.";

function StatusChip({
  status,
  approvalStatus,
}: {
  status: SalesDocument["status"];
  approvalStatus?: string | null;
}) {
  const pendingApproval = status === "draft" && approvalStatus === "pending";
  return (
    <span className={`sx-status is-${pendingApproval ? "pending" : status}`}>
      <span className="sx-status-dot" aria-hidden="true" />
      {pendingApproval
        ? "Pending Approval"
        : status[0].toUpperCase() + status.slice(1)}
    </span>
  );
}

function invoicePaymentStatus(document: SalesDocument): string {
  if (document.document_type !== "sales_invoice") return "Not applicable";
  if (document.status === "draft") return "Not applicable";

  const total = invoiceTotal(document);
  const balance = document.balance;
  const paidAmount = document.paid_amount;
  const hasTotal = total !== undefined && total !== null;
  const hasBalance = balance !== undefined && balance !== null;
  const hasPaidAmount = paidAmount !== undefined && paidAmount !== null;

  if (hasBalance && compareMoney(balance, "0") <= 0) return "Paid";
  if (hasBalance && hasTotal) {
    return compareMoney(balance, total) >= 0 ? "Unpaid" : "Partially paid";
  }
  if (hasBalance && hasPaidAmount) {
    return compareMoney(paidAmount, "0") <= 0 ? "Unpaid" : "Partially paid";
  }
  if (hasTotal && hasPaidAmount) {
    if (compareMoney(paidAmount, "0") <= 0) return "Unpaid";
    return compareMoney(paidAmount, total) >= 0 ? "Paid" : "Partially paid";
  }
  return "Unavailable";
}

function invoicePaymentStatusLabel(document: SalesDocument): string {
  if (document.document_type !== "sales_invoice") return "Not applicable";
  if (document.status === "draft") return "Not applicable";
  switch (document.payment_status) {
    case "paid":
      return "Paid";
    case "partially_paid":
      return "Partially paid";
    case "unpaid":
      return "Unpaid";
    default:
      return "Unavailable";
  }
}

function invoiceDueStatusLabel(document: SalesDocument): string {
  if (
    document.document_type !== "sales_invoice" ||
    document.status !== "issued"
  )
    return "Not applicable";
  switch (document.due_status) {
    case "upcoming":
      return "Upcoming";
    case "pending":
      return "Pending";
    case "overdue":
      return "Overdue";
    default:
      return "Unavailable";
  }
}

function invoiceTotal(document: SalesDocument): string | undefined {
  const total = document.totals?.grand_total ?? document.totals?.total;
  return typeof total === "string" ? total : undefined;
}

function canEditSalesDocument(document: SalesDocument): boolean {
  return (
    document.status === "draft" &&
    document.document_type !== "delivery_challan" &&
    document.document_type !== "sales_return"
  );
}

function invoiceSettledAmount(document: SalesDocument): string | undefined {
  return document.settled_amount ?? document.paid_amount ?? undefined;
}

function invoiceTdsAmount(document: SalesDocument): string | undefined {
  const adjustedAmount = document.tds_adjusted_amount;
  if (
    typeof adjustedAmount === "string" &&
    adjustedAmount.trim() !== "" &&
    compareMoney(adjustedAmount, "0.00") > 0
  ) {
    return adjustedAmount;
  }

  const tdsTotal = document.tds_total;
  if (
    typeof tdsTotal === "string" &&
    tdsTotal.trim() !== "" &&
    compareMoney(tdsTotal, "0.00") > 0
  ) {
    return tdsTotal;
  }
  return undefined;
}

function PaymentBreakdownInfo({
  invoiceId,
  invoiceNumber,
  tdsAmount,
}: {
  invoiceId: string;
  invoiceNumber: string;
  tdsAmount: string;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<number | null>(null);
  const tooltipId = `invoice-payment-breakdown-${invoiceId}`;

  const clearCloseTimeout = () => {
    if (closeTimeoutRef.current !== null) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };
  const closeAfterHover = () => {
    clearCloseTimeout();
    closeTimeoutRef.current = window.setTimeout(() => setOpen(false), 120);
  };
  const showTooltip = () => {
    clearCloseTimeout();
    setOpen(true);
  };

  useEffect(
    () => () => {
      if (closeTimeoutRef.current !== null)
        window.clearTimeout(closeTimeoutRef.current);
    },
    [],
  );

  useLayoutEffect(() => {
    if (!open) return undefined;
    const button = buttonRef.current;
    const tooltip = tooltipRef.current;
    if (!button || !tooltip) return undefined;

    const updatePosition = () => {
      const buttonRect = button.getBoundingClientRect();
      const tooltipRect = tooltip.getBoundingClientRect();
      const margin = 8;
      const gap = 6;
      const preferredTop = buttonRect.top - tooltipRect.height - gap;
      const top =
        preferredTop >= margin
          ? preferredTop
          : Math.max(
              margin,
              Math.min(
                buttonRect.bottom + gap,
                window.innerHeight - tooltipRect.height - margin,
              ),
            );
      const left = Math.max(
        margin,
        Math.min(
          buttonRect.left,
          window.innerWidth - tooltipRect.width - margin,
        ),
      );
      setPosition({ top, left });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="invoice-payment-breakdown-trigger"
        aria-label={`Payment breakdown for invoice ${invoiceNumber}`}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        onMouseEnter={showTooltip}
        onMouseLeave={closeAfterHover}
        onFocus={showTooltip}
        onBlur={() => {
          setOpen(false);
          clearCloseTimeout();
        }}
        onClick={showTooltip}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        i
      </button>
      {open
        ? createPortal(
            <div
              ref={tooltipRef}
              id={tooltipId}
              className="invoice-payment-breakdown-tooltip"
              role="tooltip"
              style={{ top: position.top, left: position.left }}
              onMouseEnter={showTooltip}
              onMouseLeave={closeAfterHover}
            >
              <strong>Payment Breakdown</strong>
              <div>
                <span>TDS</span>
                <strong>{formatIndianRupees(tdsAmount)}</strong>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function invoiceBalance(document: SalesDocument): string | undefined {
  const balance = document.balance;
  if (balance === undefined || balance === null) return undefined;
  return compareMoney(balance, "0.00") > 0 ? balance : "0.00";
}

function outstandingInvoiceBalance(row: OutstandingRow): string {
  if (row.balance !== undefined) return row.balance;
  const total = row.grand_total ?? row.total;
  if (total === undefined || row.paid_amount === undefined)
    throw new Error(
      "The server returned an outstanding invoice without a balance.",
    );
  return subtractMoney(total, row.paid_amount);
}

function sumKnownMoney(values: Array<string | undefined>): string | undefined {
  if (values.some((value) => value === undefined)) return undefined;
  return addMoney(
    ...values.filter((value): value is string => value !== undefined),
  );
}

type InvoiceTab =
  | "all"
  | "paid"
  | "partially_paid"
  | "unpaid"
  | "upcoming"
  | "pending"
  | "overdue"
  | "draft"
  | "issued";

const invoiceTabs: Array<{ value: InvoiceTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "paid", label: "Paid" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "unpaid", label: "Unpaid" },
  { value: "upcoming", label: "Upcoming" },
  { value: "pending", label: "Pending" },
  { value: "overdue", label: "Overdue" },
  { value: "draft", label: "Draft" },
  { value: "issued", label: "Issued" },
];

function invoiceTabFromStatus(value: string | null): InvoiceTab | undefined {
  const tab = invoiceTabs.find((item) => item.value === value);
  return tab && tab.value !== "all" ? tab.value : undefined;
}

function isInvoiceStatusFilter(
  value: string | null,
): value is Exclude<InvoiceTab, "all"> | "cancelled" {
  return value === "cancelled" || invoiceTabFromStatus(value) !== undefined;
}

type InvoiceSortKey =
  "latest" | "oldest" | "amount-high" | "amount-low" | "due-soon";

const invoiceSortOptions: Array<{ value: InvoiceSortKey; label: string }> = [
  { value: "latest", label: "Latest" },
  { value: "oldest", label: "Oldest" },
  { value: "amount-high", label: "Amount: High to Low" },
  { value: "amount-low", label: "Amount: Low to High" },
  { value: "due-soon", label: "Due Date" },
];

type InvoiceColumn =
  | "due_date"
  | "amount"
  | "paid"
  | "balance"
  | "status"
  | "payment_status"
  | "due_status";

const invoiceColumnOptions: Array<{ value: InvoiceColumn; label: string }> = [
  { value: "due_date", label: "Due Date" },
  { value: "amount", label: "Amount" },
  { value: "paid", label: "Paid Amount" },
  { value: "balance", label: "Balance" },
  { value: "status", label: "Status" },
  { value: "payment_status", label: "Payment Status" },
  { value: "due_status", label: "Due Status" },
];

function sortInvoices(
  rows: SalesDocument[],
  sort: InvoiceSortKey,
): SalesDocument[] {
  const amountOf = (row: SalesDocument) => Number(invoiceTotal(row) ?? 0);
  const copy = [...rows];
  switch (sort) {
    case "oldest":
      return copy.sort((a, b) =>
        a.document_date.localeCompare(b.document_date),
      );
    case "amount-high":
      return copy.sort((a, b) => amountOf(b) - amountOf(a));
    case "amount-low":
      return copy.sort((a, b) => amountOf(a) - amountOf(b));
    case "due-soon":
      return copy.sort((a, b) =>
        (a.due_date || "9999-12-31").localeCompare(b.due_date || "9999-12-31"),
      );
    case "latest":
    default:
      return copy.sort((a, b) =>
        b.document_date.localeCompare(a.document_date),
      );
  }
}

type InvoiceMetrics = {
  total: string | undefined;
  paid: string | undefined;
  pending: string | undefined;
  overdue: string | undefined;
};

function invoicePageSummary(
  rows: SalesDocument[],
  asOfDate: string,
): {
  count: number;
  all: InvoiceMetrics;
  thisMonth: InvoiceMetrics;
  lastMonth: InvoiceMetrics;
} {
  const invoices = rows.filter(
    (row) => row.document_type === "sales_invoice" && row.status === "issued",
  );
  const [year, month] = asOfDate.slice(0, 7).split("-").map(Number);
  const thisMonthKey = asOfDate.slice(0, 7);
  const lastMonthKey =
    month === 1
      ? `${year - 1}-12`
      : `${year}-${String(month - 1).padStart(2, "0")}`;
  const sumOrZero = (values: Array<string | undefined>) =>
    values.length === 0 ? "0.00" : sumKnownMoney(values);
  const metrics = (list: SalesDocument[]): InvoiceMetrics => ({
    total: sumOrZero(list.map(invoiceTotal)),
    paid: sumOrZero(list.map(invoiceSettledAmount)),
    pending: sumOrZero(list.map(invoiceBalance)),
    overdue: sumOrZero(
      list.filter((row) => row.due_status === "overdue").map(invoiceBalance),
    ),
  });
  const inMonth = (key: string) =>
    invoices.filter((row) => row.document_date.startsWith(key));
  return {
    count: invoices.length,
    all: metrics(invoices),
    thisMonth: metrics(inMonth(thisMonthKey)),
    lastMonth: metrics(inMonth(lastMonthKey)),
  };
}

function monthTrend(
  current: string | undefined,
  previous: string | undefined,
): { percent: number; direction: "up" | "down" | "flat" } | null {
  if (current === undefined || previous === undefined) return null;
  const before = Number(previous);
  const now = Number(current);
  if (!Number.isFinite(before) || !Number.isFinite(now) || before === 0)
    return null;
  const percent = ((now - before) / before) * 100;
  return {
    percent: Math.abs(percent),
    direction: percent > 0.004 ? "up" : percent < -0.004 ? "down" : "flat",
  };
}

type SvgIconProps = { path: string; size?: number };
function SvgIcon({ path, size = 16 }: SvgIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} />
    </svg>
  );
}

function InvoiceEyeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 12c2.8-3.8 6.3-6 10-6s7.2 2.2 10 6c-2.8 3.8-6.3 6-10 6s-7.2-2.2-10-6z" />
      <circle cx="12" cy="12" r="5.1" />
      <circle cx="12" cy="12" r="2.3" />
    </svg>
  );
}

const listIconPaths = {
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-4.3-4.3",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  chevron: "M6 9l6 6 6-6",
  check: "M5 12l5 5 9-10",
  columns: "M4 4h16v16H4zM9.5 4v16M14.5 4v16",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z",
  payment:
    "M4 7h15a2 2 0 012 2v10H5a3 3 0 01-3-3V6a3 3 0 013-3h14v4M16 12h5M18.5 15h.01",
  email: "M3 5.5h18v13H3zM3 7l9 6.5L21 7",
  whatsapp:
    "M20.5 11.5a8.5 8.5 0 01-12.4 7.6L3 20l1.2-4A8.5 8.5 0 1120.5 11.5zM8.2 6.5c-.7-.5-1.5-.2-1.7.6l-.3 1.1c.9 4.1 4.1 7.3 8.2 8.2l1.1-.3c.8-.2 1.1-1 .6-1.7l-1.2-1.8-1.7 1c-1.8-.8-3.2-2.2-4-4l1-1.7z",
  issue:
    "M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M9 14l2 2 4-4",
  invoice:
    "M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M9 13h6M9 17h4",
  paid: "M9 12l2 2 4-4M12 21a9 9 0 100-18 9 9 0 000 18z",
  pending: "M6 2h12M6 22h12M7 2v4l5 6-5 6v4M17 2v4l-5 6 5 6v4",
  overdue: "M12 8v5M12 16.5h.01M12 21a9 9 0 100-18 9 9 0 000 18z",
  trendUp: "M3 17l6-6 4 4 8-8M15 7h6v6",
  trendDown: "M3 7l6 6 4-4 8 8M15 17h6v-6",
};

function InvoiceRowActionsMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  const clearCloseTimer = useCallback(() => {
    if (closeTimer.current === null) return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      closeTimer.current = null;
    }, 250);
  }, [clearCloseTimer]);

  const focusWithinPopover = (event: FocusEvent<HTMLElement>) => {
    const nextTarget = event.relatedTarget;
    if (
      nextTarget instanceof Node &&
      (triggerRef.current?.contains(nextTarget) ||
        popoverRef.current?.contains(nextTarget))
    ) {
      return;
    }
    scheduleClose();
  };

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      const popover = popoverRef.current;
      if (!trigger || !popover) return;
      const triggerRect = trigger.getBoundingClientRect();
      const popoverRect = popover.getBoundingClientRect();
      const padding = 10;
      const gap = 6;
      const canPlaceBelow =
        triggerRect.bottom + gap + popoverRect.height <=
        window.innerHeight - padding;
      const desiredTop = canPlaceBelow
        ? triggerRect.bottom + gap
        : triggerRect.top - popoverRect.height - gap;
      const top = Math.max(
        padding,
        Math.min(desiredTop, window.innerHeight - popoverRect.height - padding),
      );
      const desiredLeft =
        triggerRect.left + triggerRect.width / 2 - popoverRect.width / 2;
      const left = Math.max(
        padding,
        Math.min(desiredLeft, window.innerWidth - popoverRect.width - padding),
      );
      setPosition({ top, left });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(
    () => () => {
      clearCloseTimer();
    },
    [clearCloseTimer],
  );

  return (
    <>
      <div className="invoice-row-menu">
        <button
          ref={triggerRef}
          type="button"
          className="invoice-row-menu-trigger"
          aria-label={label}
          aria-expanded={open}
          onMouseEnter={() => {
            clearCloseTimer();
            setOpen(true);
          }}
          onMouseLeave={scheduleClose}
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) setOpen(true);
          }}
          onBlur={focusWithinPopover}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="5" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="12" cy="19" r="1.8" />
          </svg>
        </button>
      </div>
      {open
        ? createPortal(
            <div
              ref={popoverRef}
              className="invoice-row-menu-popover"
              role="group"
              aria-label="Invoice actions"
              style={{ top: position.top, left: position.left }}
              onMouseEnter={clearCloseTimer}
              onMouseLeave={scheduleClose}
              onBlur={focusWithinPopover}
              onClick={(event) => {
                if (
                  event.target instanceof Element &&
                  event.target.closest("a, button")
                ) {
                  setOpen(false);
                }
              }}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function InvoiceReceiptDrawer({
  document,
  companyId,
  permissions,
  onClose,
  onComplete,
}: {
  document: SalesDocument;
  companyId: string;
  permissions: Permission[];
  onClose: () => void;
  onComplete?: () => void;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="invoice-receipt-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="invoice-receipt-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invoice-receipt-drawer-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="invoice-receipt-drawer-header">
          <div>
            <h2 id="invoice-receipt-drawer-title">Record Payment</h2>
            <p>{document.document_number ?? document.number ?? "Invoice"}</p>
          </div>
          <button type="button" aria-label="Close receipt" onClick={onClose}>
            ×
          </button>
        </header>
        <ReceiptFormPage
          key={document.id}
          companyId={companyId}
          permissions={permissions}
          embedded
          initialPartyId={document.party_id}
          initialInvoiceId={document.id}
          initialAmount={document.balance ?? undefined}
          onCancel={onClose}
          onComplete={onComplete ?? onClose}
        />
      </section>
    </div>
  );
}

export function SalesListPage({ permissions, companyId, role }: Props) {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const statusQuery = searchParams.get("status");
  const invoiceStatusFilter = isInvoiceStatusFilter(statusQuery)
    ? statusQuery
    : undefined;
  const isCancelledInvoicesPage =
    location.pathname === "/invoices" &&
    (searchParams.get("view") === "cancelled" ||
      invoiceStatusFilter === "cancelled");
  const requestedType = isCancelledInvoicesPage
    ? "sales_invoice"
    : (searchParams.get("document_type") ?? "sales_invoice");
  const typeParam = typeTabs.some((tab) => tab.value === requestedType)
    ? requestedType
    : historyOnlyDocumentTypes.includes(requestedType)
      ? "all"
      : "sales_invoice";
  const requestedStatusTab = invoiceTabFromStatus(statusQuery);
  const statusParam = isCancelledInvoicesPage
    ? "cancelled"
    : isInvoiceStatusFilter(statusQuery)
      ? statusQuery
      : "all";
  const requestedAttention = searchParams.get("attention");
  const attentionFilter =
    !isCancelledInvoicesPage &&
    (requestedAttention === "pending-approval" ||
      requestedAttention === "no-due-date" ||
      requestedAttention === "overdue")
      ? requestedAttention
      : "";
  const partyParam = searchParams.get("party_id") ?? "";
  const fromDate = searchParams.get("from_date") ?? "";
  const toDate = searchParams.get("to_date") ?? "";
  const [rows, setRows] = useState<SalesDocument[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [cursor, setCursor] = useState("");
  const [previousCursors, setPreviousCursors] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(25);
  const activeTab = requestedStatusTab ?? "all";
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<InvoiceSortKey>("latest");
  const [hiddenColumns, setHiddenColumns] = useState<Set<InvoiceColumn>>(
    () => new Set(),
  );
  const [showFilters, setShowFilters] = useState(false);
  const [openMenu, setOpenMenu] = useState<"sort" | "columns" | null>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [settledRequestKey, setSettledRequestKey] = useState<string | null>(
    null,
  );
  const [requestError, setRequestError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [partyRequestError, setPartyRequestError] = useState<{
    companyId: string;
    message: string;
  } | null>(null);
  const [reload, setReload] = useState(0);
  const [issuingDocumentId, setIssuingDocumentId] = useState<string | null>(
    null,
  );
  const [invoiceToIssue, setInvoiceToIssue] = useState<SalesDocument | null>(
    null,
  );
  const [issueNotice, setIssueNotice] = useState("");
  const [issueError, setIssueError] = useState("");
  const [invoiceToCancel, setInvoiceToCancel] = useState<SalesDocument | null>(
    null,
  );
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelNotice, setCancelNotice] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelStatusCheckNeeded, setCancelStatusCheckNeeded] = useState(false);
  const [emailDocument, setEmailDocument] = useState<SalesDocument | null>(
    null,
  );
  const [receiptDocument, setReceiptDocument] = useState<SalesDocument | null>(
    null,
  );
  const [sharingDocumentId, setSharingDocumentId] = useState<string | null>(
    null,
  );
  const [shareError, setShareError] = useState<{
    documentId: string;
    message: string;
  } | null>(null);
  const [adminIssueMismatchIds, setAdminIssueMismatchIds] = useState<
    Set<string>
  >(() => new Set());
  const today = new Date().toISOString().slice(0, 10);
  const manage = can("sales.manage", permissions);
  const canViewOutput = can("output.view", permissions);
  const canManageOutput = can("output.manage", permissions);
  const canManagePayments = can("payment.manage", permissions);
  const requestKey = JSON.stringify([
    companyId,
    cursor,
    fromDate,
    partyParam,
    reload,
    statusParam,
    toDate,
    typeParam,
    pageSize,
  ]);
  const loading = settledRequestKey !== requestKey;
  const visibleRows = rows.filter((row) => {
    if (isCancelledInvoicesPage) {
      if (row.document_type !== "sales_invoice" || row.status !== "cancelled")
        return false;
    } else if (
      row.document_type === "sales_invoice" &&
      row.status === "cancelled"
    ) {
      return false;
    }
    if (attentionFilter === "pending-approval")
      return row.status === "draft" && row.approval_status === "pending";
    if (attentionFilter === "no-due-date")
      return row.status === "issued" && !row.due_date;
    if (attentionFilter === "overdue") return row.due_status === "overdue";
    return true;
  });
  const error =
    (requestError?.key === requestKey ? requestError.message : "") ||
    (partyRequestError?.companyId === companyId
      ? partyRequestError.message
      : "");

  useEffect(() => {
    const controller = new AbortController();
    void getSalesDataSource()
      .then((source) =>
        source.list(
          companyId,
          {
            document_type: typeParam as SalesDocument["document_type"] | "all",
            status: statusParam,
            party_id: partyParam || undefined,
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
            per_page: pageSize,
            cursor: cursor || undefined,
          },
          controller.signal,
        ),
      )
      .then((result) => {
        if (!controller.signal.aborted) {
          setRows(result.data);
          setNextCursor(result.next_cursor ?? result.next ?? null);
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted)
          setRequestError({ key: requestKey, message: errorText(caught) });
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledRequestKey(requestKey);
      });
    return () => controller.abort();
  }, [
    companyId,
    cursor,
    fromDate,
    partyParam,
    reload,
    statusParam,
    toDate,
    typeParam,
    pageSize,
    requestKey,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    void getPartyDataSource()
      .then((source) =>
        source.list(
          companyId,
          { page: 1, per_page: 100, is_active: true },
          controller.signal,
        ),
      )
      .then((result) => {
        if (!controller.signal.aborted) {
          setParties(
            result.data.filter(
              (party) => party.type === "customer" || party.type === "both",
            ),
          );
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted)
          setPartyRequestError({ companyId, message: errorText(caught) });
      });
    return () => controller.abort();
  }, [companyId]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!controlsRef.current?.contains(event.target as Node))
        setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const setFilter = (
    key: "document_type" | "status" | "party_id" | "from_date" | "to_date",
    value: string,
  ) => {
    const next = new URLSearchParams(searchParams);
    if (value === "" || (value === "all" && key !== "document_type"))
      next.delete(key);
    else next.set(key, value);
    if (key === "status" || key === "document_type") {
      next.delete("attention");
      next.delete("payment_status");
    }
    setSearchParams(next);
    setCursor("");
    setPreviousCursors([]);
  };

  const selectInvoiceTab = (tab: InvoiceTab) => {
    const next = new URLSearchParams(searchParams);
    next.delete("payment_status");
    next.delete("attention");
    next.delete("view");
    if (tab === "all") next.delete("status");
    else next.set("status", tab);
    setSearchParams(next);
    setCursor("");
    setPreviousCursors([]);
  };

  const panelFilterCount =
    (typeParam !== "sales_invoice" ? 1 : 0) +
    (partyParam !== "" ? 1 : 0) +
    (fromDate !== "" ? 1 : 0) +
    (toDate !== "" ? 1 : 0);
  const hasFilters =
    (!isCancelledInvoicesPage && typeParam !== "all") ||
    (!isCancelledInvoicesPage && statusParam !== "all") ||
    partyParam !== "" ||
    fromDate !== "" ||
    toDate !== "" ||
    attentionFilter !== "" ||
    activeTab !== "all" ||
    search.trim() !== "";
  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    [
      "document_type",
      "status",
      "party_id",
      "from_date",
      "to_date",
      "attention",
      "payment_status",
      "view",
    ].forEach((key) => next.delete(key));
    setSearchParams(next);
    setSearch("");
    setCursor("");
    setPreviousCursors([]);
  };

  const shareInvoiceViaWhatsApp = async (row: SalesDocument) => {
    if (sharingDocumentId) return;
    setSharingDocumentId(row.id);
    setShareError(null);
    try {
      const source = await getSalesDataSource();
      const result = await source.whatsapp(companyId, row.id);
      if (!isValidWhatsAppUrl(result.url)) {
        setShareError({
          documentId: row.id,
          message: "The server returned an invalid WhatsApp link.",
        });
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (caught) {
      setShareError({ documentId: row.id, message: errorText(caught) });
    } finally {
      setSharingDocumentId(null);
    }
  };
  const issueDraft = (row: SalesDocument) => {
    if (
      issuingDocumentId ||
      row.status !== "draft" ||
      row.approval_status === "pending" ||
      row.document_type !== "sales_invoice"
    )
      return;
    setInvoiceToIssue(row);
  };
  const confirmIssueDraft = async () => {
    const row = invoiceToIssue;
    if (!row || issuingDocumentId) return;
    setIssuingDocumentId(row.id);
    setIssueNotice("");
    setIssueError("");
    try {
      const source = await getSalesDataSource();
      const warehouseId = row.warehouse_id ?? row.warehouse?.id;
      const attempt = await issueAndReconcile(
        () =>
          warehouseId
            ? source.issue(companyId, row.id, warehouseId)
            : source.issue(companyId, row.id),
        (signal) => source.get(companyId, row.id, signal),
      );
      if (attempt.status === "unconfirmed") {
        const currentDocument = attempt.currentDocument;
        if (currentDocument) {
          setRows((current) =>
            current.map((item) =>
              item.id === row.id ? currentDocument : item,
            ),
          );
        }
        setIssueError(issueOutcomeError(attempt));
        return;
      }
      setRows((current) =>
        current.map((item) => (item.id === row.id ? attempt.document : item)),
      );
      if (attempt.status === "pending" && expectsDirectIssue(role)) {
        setAdminIssueMismatchIds((current) => new Set(current).add(row.id));
        setIssueError(unexpectedApprovalForDirectIssuer);
      } else if (attempt.status === "issued") {
        setIssueNotice(
          "Invoice successfully generated! Your billing process is complete.",
        );
      } else if (attempt.approvalId) {
        setIssueNotice(
          `Issue request #${attempt.approvalId} submitted; this invoice is pending approval.`,
        );
      } else {
        setIssueNotice("This invoice is pending approval.");
      }
      setReload((value) => value + 1);
    } catch (caught) {
      setIssueError(errorText(caught));
    } finally {
      setIssuingDocumentId(null);
      setInvoiceToIssue(null);
    }
  };
  const applyInvoiceUpdate = (updated: SalesDocument) => {
    setRows((current) =>
      current.flatMap((row) => {
        if (row.id !== updated.id) return [row];
        return statusParam === "issued" && updated.status !== "issued"
          ? []
          : [updated];
      }),
    );
  };
  const refreshFilteredInvoiceList = () => {
    if (activeTab === "pending" || activeTab === "overdue") {
      setReload((value) => value + 1);
    }
  };
  const cancelInvoice = async () => {
    const target = invoiceToCancel;
    if (
      !target ||
      !manage ||
      cancelBusy ||
      target.document_type !== "sales_invoice" ||
      target.status !== "issued" ||
      invoicePaymentStatus(target) !== "Unpaid"
    )
      return;
    setCancelBusy(true);
    setCancelError("");
    setCancelNotice("");
    setCancelStatusCheckNeeded(false);
    try {
      const source = await getSalesDataSource();
      const attempt = await cancelAndReconcile(
        () => source.cancel(companyId, target.id),
        () => source.get(companyId, target.id),
      );
      if (attempt.status === "cancelled") {
        applyInvoiceUpdate(attempt.document);
        refreshFilteredInvoiceList();
        setInvoiceToCancel(null);
        setCancelDialogOpen(false);
        setCancelStatusCheckNeeded(false);
        setCancelNotice(
          cancellationSuccessMessage(attempt.document, attempt.reconciled),
        );
      } else {
        if (attempt.status === "failed") {
          applyInvoiceUpdate(attempt.document);
          setInvoiceToCancel(attempt.document);
        }
        setCancelError(attempt.message);
        setCancelStatusCheckNeeded(attempt.status === "unverified");
      }
    } catch (caught) {
      setCancelError(errorText(caught));
    } finally {
      setCancelBusy(false);
    }
  };
  const verifyInvoiceCancellation = async () => {
    const target = invoiceToCancel;
    if (!target || !manage || cancelBusy || !cancelStatusCheckNeeded) return;
    setCancelBusy(true);
    setCancelError("");
    try {
      const source = await getSalesDataSource();
      const current = await source.get(companyId, target.id);
      applyInvoiceUpdate(current);
      setInvoiceToCancel(current);
      setCancelStatusCheckNeeded(false);
      if (current.status === "cancelled") {
        refreshFilteredInvoiceList();
        setInvoiceToCancel(null);
        setCancelDialogOpen(false);
        setCancelNotice(cancellationSuccessMessage(current, true));
      } else {
        const status =
          current.status[0].toUpperCase() + current.status.slice(1);
        setCancelError(`Current status: ${status}.`);
      }
    } catch (caught) {
      setCancelError(
        `Status check failed: ${errorText(caught)} Current status is unknown. Check before retrying.`,
      );
      setCancelStatusCheckNeeded(true);
    } finally {
      setCancelBusy(false);
    }
  };
  const newDocumentType = isSalesDocumentCreationType(typeParam)
    ? typeParam
    : "sales_invoice";
  const ready = !loading && !error;
  const invoiceOverview = invoicePageSummary(visibleRows, today);
  const showInvoiceOverview =
    ready &&
    invoiceOverview.count > 0 &&
    (typeParam === "all" || typeParam === "sales_invoice") &&
    (statusParam === "all" ||
      statusParam === "issued" ||
      (invoiceStatusFilter !== undefined &&
        invoiceStatusFilter !== "cancelled"));

  const searchTerm = search.trim().toLowerCase();
  const shownRows = sortInvoices(
    visibleRows.filter((row) => {
      if (!searchTerm) return true;
      return [
        row.document_number,
        row.number,
        row.party?.display_name,
        row.party?.gstin,
        row.reference,
        documentTypeLabel(row.document_type),
      ]
        .filter((value): value is string => typeof value === "string")
        .some((value) => value.toLowerCase().includes(searchTerm));
    }),
    sortKey,
  );
  const showColumn = (column: InvoiceColumn) => !hiddenColumns.has(column);
  const toggleColumn = (column: InvoiceColumn) =>
    setHiddenColumns((current) => {
      const next = new Set(current);
      if (next.has(column)) next.delete(column);
      else next.add(column);
      return next;
    });
  const sortLabel =
    invoiceSortOptions.find((option) => option.value === sortKey)?.label ??
    "Latest";

  const statCards: Array<{
    key: string;
    tone: "total" | "paid" | "pending" | "overdue";
    label: string;
    value: string | undefined;
    trend: ReturnType<typeof monthTrend>;
    icon: string;
    higherIsBad?: boolean;
  }> = [
    {
      key: "total",
      tone: "total",
      label: "Total Invoices",
      value: invoiceOverview.all.total,
      trend: monthTrend(
        invoiceOverview.thisMonth.total,
        invoiceOverview.lastMonth.total,
      ),
      icon: listIconPaths.invoice,
    },
    {
      key: "paid",
      tone: "paid",
      label: "Paid Invoices",
      value: invoiceOverview.all.paid,
      trend: monthTrend(
        invoiceOverview.thisMonth.paid,
        invoiceOverview.lastMonth.paid,
      ),
      icon: listIconPaths.paid,
    },
    {
      key: "pending",
      tone: "pending",
      label: "Pending Invoices",
      value: invoiceOverview.all.pending,
      trend: monthTrend(
        invoiceOverview.thisMonth.pending,
        invoiceOverview.lastMonth.pending,
      ),
      icon: listIconPaths.pending,
      higherIsBad: true,
    },
    {
      key: "overdue",
      tone: "overdue",
      label: "Overdue Invoices",
      value: invoiceOverview.all.overdue,
      trend: monthTrend(
        invoiceOverview.thisMonth.overdue,
        invoiceOverview.lastMonth.overdue,
      ),
      icon: listIconPaths.overdue,
      higherIsBad: true,
    },
  ];

  return (
    <section
      className="page-content invoice-list-page"
      aria-label={isCancelledInvoicesPage ? "Cancelled Invoices" : "Invoices"}
    >
      <MockModeBanner />

      {showInvoiceOverview ? (
        <section className="invoice-stats" aria-label="Invoice Summary">
          {statCards.map((card) => {
            const trend = card.trend;
            const good =
              trend && trend.direction !== "flat"
                ? (trend.direction === "up") !== Boolean(card.higherIsBad)
                : null;
            return (
              <article
                className={`invoice-stat-card is-${card.tone}`}
                key={card.key}
              >
                <div className="invoice-stat-top">
                  <div className="invoice-stat-copy">
                    <span>{card.label}</span>
                    <strong>
                      {card.value === undefined
                        ? "—"
                        : formatIndianRupees(card.value)}
                    </strong>
                  </div>
                  <span className="invoice-stat-icon" aria-hidden="true">
                    <SvgIcon path={card.icon} size={18} />
                  </span>
                </div>
                <p
                  className={`invoice-stat-trend ${
                    good === null ? "" : good ? "is-good" : "is-bad"
                  }`}
                >
                  {trend ? (
                    <>
                      <span className="invoice-stat-trend-value">
                        <SvgIcon
                          path={
                            trend.direction === "down"
                              ? listIconPaths.trendDown
                              : listIconPaths.trendUp
                          }
                          size={14}
                        />
                        {trend.percent.toFixed(2)}%
                      </span>
                      <span className="invoice-stat-trend-caption">
                        from last month
                      </span>
                    </>
                  ) : (
                    "No data for last month"
                  )}
                </p>
              </article>
            );
          })}
        </section>
      ) : null}

      {!isCancelledInvoicesPage ? (
        <div className="invoice-tabs" role="tablist" aria-label="Invoice views">
          {invoiceTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.value}
              className={activeTab === tab.value ? "is-active" : ""}
              onClick={() => selectInvoiceTab(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="invoice-controls" ref={controlsRef}>
        <label className="invoice-search-box">
          <span className="sr-only">Search invoices</span>
          <SvgIcon path={listIconPaths.search} />
          <input
            className="finance-control"
            type="search"
            placeholder="Search by transaction, customers, invoice etc."
            aria-label="Search invoices"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="invoice-control-button"
          aria-expanded={showFilters}
          aria-controls="invoice-filter-panel"
          onClick={() => setShowFilters((value) => !value)}
        >
          <SvgIcon path={listIconPaths.filter} />
          Filter
          {panelFilterCount > 0 ? (
            <span className="invoice-control-badge">{panelFilterCount}</span>
          ) : null}
        </button>

        <div className="invoice-controls-right">
          <div className="invoice-menu">
            <button
              type="button"
              className="invoice-control-button"
              aria-haspopup="menu"
              aria-expanded={openMenu === "sort"}
              onClick={() =>
                setOpenMenu((current) => (current === "sort" ? null : "sort"))
              }
            >
              <span>
                Sort By: <strong>{sortLabel}</strong>
              </span>
              <SvgIcon path={listIconPaths.chevron} />
            </button>
            {openMenu === "sort" ? (
              <div className="invoice-menu-panel" role="menu">
                {invoiceSortOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sortKey === option.value}
                    onClick={() => {
                      setSortKey(option.value);
                      setOpenMenu(null);
                    }}
                  >
                    <span className="invoice-menu-check">
                      {sortKey === option.value ? (
                        <SvgIcon path={listIconPaths.check} size={14} />
                      ) : null}
                    </span>
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="invoice-menu">
            <button
              type="button"
              className="invoice-control-button"
              aria-haspopup="menu"
              aria-expanded={openMenu === "columns"}
              onClick={() =>
                setOpenMenu((current) =>
                  current === "columns" ? null : "columns",
                )
              }
            >
              <SvgIcon path={listIconPaths.columns} />
              Columns
              <SvgIcon path={listIconPaths.chevron} />
            </button>
            {openMenu === "columns" ? (
              <div className="invoice-menu-panel" role="menu">
                {invoiceColumnOptions.map((option) => (
                  <label key={option.value} className="invoice-menu-checkbox">
                    <input
                      type="checkbox"
                      checked={showColumn(option.value)}
                      onChange={() => toggleColumn(option.value)}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {showFilters ? (
        <div
          id="invoice-filter-panel"
          className="invoice-toolbar"
          aria-label="Invoice filters"
        >
          {!isCancelledInvoicesPage ? (
            <label className="invoice-form-field">
              <span>Invoice Type</span>
              <select
                className="finance-control"
                aria-label="Document type"
                value={typeParam}
                onChange={(event) =>
                  setFilter("document_type", event.target.value)
                }
              >
                {typeTabs.map((tab) => (
                  <option key={tab.value} value={tab.value}>
                    {tab.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="invoice-form-field">
            <span>From Date</span>
            <input
              className="finance-control"
              aria-label="From date"
              type="date"
              value={fromDate}
              onChange={(event) => setFilter("from_date", event.target.value)}
            />
          </label>
          <label className="invoice-form-field">
            <span>To Date</span>
            <input
              className="finance-control"
              aria-label="To date"
              type="date"
              value={toDate}
              onChange={(event) => setFilter("to_date", event.target.value)}
            />
          </label>
          <label className="invoice-form-field">
            <span>Customer</span>
            <select
              className="finance-control"
              aria-label="Filter by customer"
              value={partyParam}
              onChange={(event) => setFilter("party_id", event.target.value)}
            >
              <option value="">All Customers</option>
              {parties.map((party) => (
                <option key={party.id} value={party.id}>
                  {party.display_name}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      <div className="invoice-list-meta">
        <p aria-live="polite">
          {typeParam === "sales_invoice"
            ? `${shownRows.length} Invoices Displayed Below`
            : `${shownRows.length} documents on this page`}
        </p>
        <div className="invoice-list-meta-actions">
          <span>
            {typeTabs.find((tab) => tab.value === typeParam)?.label ??
              "Invoices"}
          </span>
          {hasFilters ? (
            <button
              type="button"
              className="invoice-clear-filters"
              onClick={clearFilters}
            >
              Clear Filters
            </button>
          ) : null}
        </div>
        {issueNotice ? (
          <p className="invoice-action-notice" role="status">
            <span>{issueNotice}</span>
            {issueNotice ===
            "Invoice successfully generated! Your billing process is complete." ? (
              <>
                {" "}
                <span>Thanks for issuing this invoice.</span>
              </>
            ) : null}
          </p>
        ) : null}
        {issueError ? (
          <p className="invoice-action-error" role="alert">
            Invoice not issued: {issueError}
          </p>
        ) : null}
        {cancelNotice ? (
          <p className="invoice-action-notice" role="status">
            {cancelNotice}
          </p>
        ) : null}
        {cancelError && !cancelDialogOpen ? (
          <p className="invoice-action-error" role="alert">
            <strong>Invoice not cancelled.</strong> {cancelError}
            {cancelStatusCheckNeeded ? (
              <>
                {" "}
                <button
                  type="button"
                  className="secondary-button"
                  disabled={cancelBusy}
                  onClick={() => void verifyInvoiceCancellation()}
                >
                  {cancelBusy ? "Checking status…" : "Check invoice status"}
                </button>
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      {loading ? (
        <div className="invoice-table-scroll finance-table-scroll">
          <table
            className="invoice-table finance-table"
            aria-label="Loading invoices"
          >
            <tbody aria-busy="true">
              {Array.from({ length: 7 }, (_, index) => (
                <tr className="invoice-skeleton-row" key={index}>
                  <td colSpan={8}>
                    <span className="loading-skeleton" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="sr-only" role="status">
            Loading invoices.
          </p>
        </div>
      ) : error ? (
        <div className="invoice-state-panel" role="alert">
          <h2>Could not load invoices</h2>
          <p>{error}</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setReload((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      ) : shownRows.length === 0 ? (
        <div className="invoice-state-panel finance-empty-state">
          <span className="invoice-empty-mark" aria-hidden="true">
            □
          </span>
          <h2>No data found</h2>
          <p>
            {isCancelledInvoicesPage
              ? hasFilters
                ? "Change the filters to find more cancelled invoices."
                : "Cancelled invoices will appear here."
              : attentionFilter && nextCursor
                ? "Use Next to check the next page of invoices."
                : hasFilters
                  ? "Try changing the filters or clear them to see more documents."
                  : "Create your first invoice to see it here."}
          </p>
          {hasFilters ? (
            <button
              type="button"
              className="secondary-button"
              onClick={clearFilters}
            >
              Clear Filters
            </button>
          ) : null}
          {manage && !isCancelledInvoicesPage ? (
            <button
              type="button"
              className="primary-button"
              onClick={() => navigate(`/invoices/new?type=${newDocumentType}`)}
            >
              Create Invoice
            </button>
          ) : null}
        </div>
      ) : (
        <div className="invoice-table-scroll finance-table-scroll is-compact">
          <table className="invoice-table finance-table">
            <thead>
              <tr>
                <th scope="col">Invoice Number</th>
                <th scope="col">Customer Name</th>
                <th scope="col">Invoice Date</th>
                {showColumn("due_date") ? <th scope="col">Due Date</th> : null}
                {showColumn("amount") ? (
                  <th scope="col" className="is-numeric">
                    Total Amount
                  </th>
                ) : null}
                {showColumn("paid") ? (
                  <th scope="col" className="is-numeric">
                    Paid Amount
                  </th>
                ) : null}
                {showColumn("balance") ? (
                  <th scope="col" className="is-numeric">
                    Outstanding
                  </th>
                ) : null}
                {showColumn("status") ? (
                  <th scope="col" className="column-status">
                    Status
                  </th>
                ) : null}
                {showColumn("payment_status") ? (
                  <th scope="col" className="column-status">
                    Payment Status
                  </th>
                ) : null}
                {showColumn("due_status") ? (
                  <th scope="col" className="column-status">
                    Due Status
                  </th>
                ) : null}
                <th scope="col" className="column-actions">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {shownRows.map((row) => {
                const customerName =
                  row.party?.display_name ?? `Customer ${row.party_id}`;
                const amount =
                  row.totals?.grand_total ?? row.totals?.total ?? "—";
                const paidAmount = invoiceSettledAmount(row);
                const tdsAmount = invoiceTdsAmount(row);
                const receiptBalance =
                  row.balance ??
                  (amount !== "—" && paidAmount !== undefined
                    ? subtractMoney(amount, paidAmount)
                    : undefined);
                const paidStatus = invoicePaymentStatus(row);
                const paidStatusLabel = invoicePaymentStatusLabel(row);
                const dueStatusLabel = invoiceDueStatusLabel(row);
                const unexpectedAdminApproval = adminIssueMismatchIds.has(
                  row.id,
                );
                const pendingApproval =
                  row.status === "draft" &&
                  row.approval_status === "pending" &&
                  !unexpectedAdminApproval;
                const overdue = row.due_status === "overdue";
                const detailPath = `/invoices/${encodeURIComponent(row.id)}`;
                return (
                  <tr key={row.id}>
                    <td>
                      <Link
                        className="invoice-number-link"
                        to={detailPath}
                        aria-label={`Open ${row.document_number ?? row.number ?? (pendingApproval ? "pending approval" : "draft")} details`}
                      >
                        {row.document_number ??
                          row.number ??
                          (pendingApproval ? "Pending Approval" : "Draft")}
                      </Link>
                      <small className="invoice-customer-gstin">
                        {documentTypeLabel(row.document_type)}
                      </small>
                    </td>
                    <td>
                      <div className="invoice-customer-cell">
                        <span className="invoice-customer-text">
                          <strong className="invoice-customer-name">
                            {customerName}
                          </strong>
                          {row.party?.gstin ? (
                            <small className="invoice-customer-gstin">
                              {row.party.gstin}
                            </small>
                          ) : null}
                        </span>
                      </div>
                    </td>
                    <td className="invoice-date">
                      {formatFinanceTableDate(row.document_date)}
                    </td>
                    {showColumn("due_date") ? (
                      <td className="invoice-date">
                        {overdue ? (
                          <span className="invoice-overdue">
                            Overdue · {formatFinanceTableDate(row.due_date)}
                          </span>
                        ) : row.due_date ? (
                          formatFinanceTableDate(row.due_date)
                        ) : (
                          "—"
                        )}
                      </td>
                    ) : null}
                    {showColumn("amount") ? (
                      <td className="invoice-amount">
                        {typeof amount === "string"
                          ? formatIndianRupees(amount)
                          : "—"}
                      </td>
                    ) : null}
                    {showColumn("paid") ? (
                      <td className="invoice-amount">
                        <span className="invoice-paid-amount-wrap">
                          <span>
                            {paidAmount === undefined
                              ? "—"
                              : formatIndianRupees(paidAmount)}
                          </span>
                          {row.document_type === "sales_invoice" &&
                          row.status === "issued" &&
                          tdsAmount !== undefined ? (
                            <PaymentBreakdownInfo
                              invoiceId={row.id}
                              invoiceNumber={
                                row.document_number ?? row.number ?? row.id
                              }
                              tdsAmount={tdsAmount}
                            />
                          ) : null}
                        </span>
                      </td>
                    ) : null}
                    {showColumn("balance") ? (
                      <td className="invoice-amount">
                        {row.balance !== undefined && row.balance !== null
                          ? formatIndianRupees(row.balance)
                          : "—"}
                      </td>
                    ) : null}
                    {showColumn("status") ? (
                      <td className="column-status">
                        <span
                          className={`status-chip invoice-status finance-status ${pendingApproval ? "pending" : row.status}`}
                        >
                          <span aria-hidden="true">
                            {row.status === "issued"
                              ? "✓"
                              : row.status === "cancelled"
                                ? "×"
                                : "○"}
                          </span>
                          {pendingApproval
                            ? "Pending Approval"
                            : row.status[0].toUpperCase() + row.status.slice(1)}
                        </span>
                      </td>
                    ) : null}
                    {showColumn("payment_status") ? (
                      <td className="column-status">
                        <span
                          className={`status-chip invoice-payment-status finance-status ${paidStatusLabel.toLowerCase().replaceAll(" ", "-")}`}
                        >
                          {paidStatusLabel}
                        </span>
                      </td>
                    ) : null}
                    {showColumn("due_status") ? (
                      <td className="column-status">
                        <span
                          className={`status-chip invoice-due-status finance-status ${dueStatusLabel.toLowerCase().replaceAll(" ", "-")}`}
                        >
                          {dueStatusLabel}
                        </span>
                      </td>
                    ) : null}
                    <td className="column-actions">
                      {isCancelledInvoicesPage ? (
                        <Link
                          className="invoice-cancelled-view-trigger finance-action-button finance-action-view"
                          to={detailPath}
                          aria-label={`View details for ${row.document_number ?? row.number ?? "invoice"}`}
                          title="View Details"
                        >
                          <InvoiceEyeIcon size={20} />
                        </Link>
                      ) : (
                        <InvoiceRowActionsMenu
                          label={`More actions for ${row.document_number ?? row.number ?? "draft"}`}
                        >
                          <Link to={detailPath}>
                            <span
                              className="invoice-action-icon is-view"
                              aria-hidden="true"
                            >
                              <InvoiceEyeIcon size={16} />
                            </span>
                            View Details
                          </Link>
                          {manage && canEditSalesDocument(row) ? (
                            <Link
                              to={`/invoices/${encodeURIComponent(row.id)}/edit`}
                            >
                              <span
                                className="invoice-action-icon is-edit"
                                aria-hidden="true"
                              >
                                <SvgIcon path={listIconPaths.edit} size={16} />
                              </span>
                              {row.document_type === "sales_invoice"
                                ? "Edit Invoice"
                                : "Edit Draft"}
                            </Link>
                          ) : null}
                          {row.document_type === "sales_invoice" &&
                          row.status === "issued" &&
                          receiptBalance !== undefined &&
                          compareMoney(receiptBalance, "0") > 0 &&
                          canManagePayments ? (
                            <button
                              type="button"
                              onClick={() =>
                                setReceiptDocument({
                                  ...row,
                                  balance: receiptBalance,
                                })
                              }
                            >
                              <span
                                className="invoice-action-icon is-payment"
                                aria-hidden="true"
                              >
                                <SvgIcon
                                  path={listIconPaths.payment}
                                  size={16}
                                />
                              </span>
                              Record Payment
                            </button>
                          ) : null}
                          {row.document_type === "sales_invoice" &&
                          row.status === "draft" &&
                          canManagePayments ? (
                            <button
                              type="button"
                              disabled
                              title="Issue the invoice before recording a payment."
                            >
                              <span
                                className="invoice-action-icon is-payment"
                                aria-hidden="true"
                              >
                                <SvgIcon
                                  path={listIconPaths.payment}
                                  size={16}
                                />
                              </span>
                              Record Payment (issue invoice first)
                            </button>
                          ) : null}
                          {row.document_type === "sales_invoice" &&
                          row.status === "issued" &&
                          canManageOutput ? (
                            <button
                              type="button"
                              onClick={() => setEmailDocument(row)}
                            >
                              <span
                                className="invoice-action-icon is-email"
                                aria-hidden="true"
                              >
                                <SvgIcon path={listIconPaths.email} size={16} />
                              </span>
                              Email Invoice
                            </button>
                          ) : null}
                          {manage &&
                          row.document_type === "sales_invoice" &&
                          row.status === "issued" &&
                          paidStatus === "Unpaid" ? (
                            <button
                              type="button"
                              disabled={
                                cancelStatusCheckNeeded &&
                                invoiceToCancel?.id !== row.id
                              }
                              onClick={() => {
                                const resolvingStatus =
                                  cancelStatusCheckNeeded &&
                                  invoiceToCancel?.id === row.id;
                                if (!resolvingStatus) {
                                  setCancelError("");
                                  setCancelNotice("");
                                  setCancelStatusCheckNeeded(false);
                                  setInvoiceToCancel(row);
                                }
                                setCancelDialogOpen(true);
                              }}
                            >
                              <span
                                className="invoice-action-icon is-cancel"
                                aria-hidden="true"
                              >
                                <SvgIcon
                                  path="M6 6l12 12M18 6L6 18"
                                  size={16}
                                />
                              </span>
                              Cancel Invoice
                            </button>
                          ) : null}
                          {row.document_type === "sales_invoice" &&
                          row.status === "issued" &&
                          canViewOutput ? (
                            <button
                              type="button"
                              disabled={sharingDocumentId !== null}
                              onClick={() => void shareInvoiceViaWhatsApp(row)}
                            >
                              <span
                                className="invoice-action-icon is-whatsapp"
                                aria-hidden="true"
                              >
                                <SvgIcon
                                  path={listIconPaths.whatsapp}
                                  size={16}
                                />
                              </span>
                              {sharingDocumentId === row.id
                                ? "Opening WhatsApp…"
                                : "Share via WhatsApp"}
                            </button>
                          ) : null}
                          {shareError?.documentId === row.id ? (
                            <p className="invoice-row-share-error" role="alert">
                              Could not share invoice: {shareError.message}
                            </p>
                          ) : null}
                          {manage &&
                          row.status === "draft" &&
                          row.document_type === "sales_invoice" ? (
                            <button
                              type="button"
                              disabled={
                                issuingDocumentId !== null ||
                                pendingApproval ||
                                unexpectedAdminApproval
                              }
                              onClick={() => void issueDraft(row)}
                            >
                              <span
                                className="invoice-action-icon is-issue"
                                aria-hidden="true"
                              >
                                <SvgIcon path={listIconPaths.issue} size={16} />
                              </span>
                              {unexpectedAdminApproval
                                ? "Issue Unavailable"
                                : pendingApproval
                                  ? "Pending Approval"
                                  : issuingDocumentId === row.id
                                    ? "Submitting…"
                                    : "Issue Invoice"}
                            </button>
                          ) : null}
                        </InvoiceRowActionsMenu>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {ready ? (
        <FinancePagination
          page={previousCursors.length + 1}
          pageSize={pageSize}
          itemCount={rows.length}
          itemLabel="Invoices"
          itemLabelSingular="Invoice"
          canPrevious={previousCursors.length > 0}
          canNext={Boolean(nextCursor)}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCursor("");
            setPreviousCursors([]);
          }}
          onPrevious={() => {
            setCursor(previousCursors[previousCursors.length - 1] ?? "");
            setPreviousCursors((current) => current.slice(0, -1));
          }}
          onNext={() => {
            setPreviousCursors((current) => [...current, cursor]);
            setCursor(nextCursor ?? "");
          }}
        />
      ) : null}
      {emailDocument ? (
        <EmailDialog
          companyId={companyId}
          documentId={emailDocument.id}
          documentType={emailDocument.document_type}
          defaultEmail={emailDocument.party?.email}
          onClose={() => setEmailDocument(null)}
        />
      ) : null}
      {receiptDocument ? (
        <InvoiceReceiptDrawer
          document={receiptDocument}
          companyId={companyId}
          permissions={permissions}
          onClose={() => setReceiptDocument(null)}
          onComplete={() => {
            setReceiptDocument(null);
            setReload((value) => value + 1);
          }}
        />
      ) : null}
      {invoiceToIssue ? (
        <SalesConfirmationDialog
          title="Would you like to proceed with issuing this invoice?"
          description={<InvoiceIssuanceConfirmationMessage />}
          cancelLabel="Keep draft"
          confirmLabel="Issue Invoice"
          busyLabel="Issuing…"
          busy={issuingDocumentId === invoiceToIssue.id}
          onCancel={() => setInvoiceToIssue(null)}
          onConfirm={() => void confirmIssueDraft()}
        />
      ) : null}
      {invoiceToCancel && cancelDialogOpen ? (
        <div className="sx-modal-backdrop" role="presentation">
          <div
            className="sx-modal sx-cancel-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-invoice-title"
          >
            <div className="sx-modal-head">
              <span className="sx-modal-icon">
                <Icon name="alert" />
              </span>
              <div>
                <h2 id="cancel-invoice-title">Cancel this invoice?</h2>
                <p className="sx-muted-text">
                  <CancellationConfirmationMessage document={invoiceToCancel} />
                </p>
              </div>
            </div>
            {cancelError ? (
              <div className="sx-modal-body">
                <p role="alert" className="sx-alert is-danger">
                  <strong>Invoice not cancelled.</strong>
                  <span>{cancelError}</span>
                </p>
              </div>
            ) : null}
            <div className="sx-modal-actions">
              <button
                type="button"
                className="sx-btn sx-btn-secondary"
                disabled={cancelBusy}
                onClick={() => {
                  setCancelDialogOpen(false);
                  if (!cancelStatusCheckNeeded) setInvoiceToCancel(null);
                }}
              >
                Keep invoice
              </button>
              {cancelStatusCheckNeeded ? (
                <button
                  type="button"
                  className="sx-btn sx-btn-secondary"
                  disabled={cancelBusy}
                  onClick={() => void verifyInvoiceCancellation()}
                >
                  {cancelBusy ? "Checking status…" : "Check invoice status"}
                </button>
              ) : null}
              <button
                type="button"
                className="sx-btn sx-btn-danger"
                disabled={
                  cancelBusy ||
                  cancelStatusCheckNeeded ||
                  invoiceToCancel.status !== "issued"
                }
                onClick={() => void cancelInvoice()}
              >
                {cancelBusy
                  ? cancelStatusCheckNeeded
                    ? "Checking status…"
                    : "Cancelling…"
                  : cancelStatusCheckNeeded
                    ? "Check status before retrying"
                    : invoiceToCancel.status === "issued"
                      ? "Confirm cancellation"
                      : "Cancellation unavailable"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function StatusIcon({ status }: { status: SalesShare["status"] }) {
  const icons = { queued: "◷", sent: "✓", failed: "!", read: "✓✓" };
  return <span aria-hidden="true">{icons[status]}</span>;
}

function SharesList({
  companyId,
  documentId,
  onClose,
}: {
  companyId: string;
  documentId: string;
  onClose?: () => void;
}) {
  const [rows, setRows] = useState<SalesShare[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [previous, setPrevious] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; requestId?: string }>();
  const retryRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const controller = new AbortController();
    retryRef.current = () => {
      setLoading(true);
      setError(undefined);
      void load(cursor);
    };
    async function load(activeCursor?: string) {
      try {
        const source = await getSalesDataSource();
        const result = await source.shares(
          companyId,
          documentId,
          activeCursor,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setRows(result.data);
          setNext(result.next_cursor ?? result.next ?? null);
          setPrevious(result.prev_cursor ?? result.previous ?? null);
        }
      } catch (caught) {
        if (!controller.signal.aborted) {
          const apiError = caught instanceof ApiError ? caught : null;
          setError({
            message: getApiErrorMessage(caught, "Could not load shares."),
            requestId: apiError?.requestId,
          });
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load(cursor);
    return () => controller.abort();
  }, [companyId, documentId, cursor]);

  return (
    <div className="sx-card sx-shares">
      <div className="sx-card-head">
        <h2>Shares</h2>
        {onClose ? (
          <button
            type="button"
            className="sx-btn sx-btn-ghost sx-btn-sm"
            onClick={onClose}
          >
            Close
          </button>
        ) : null}
      </div>
      {loading ? (
        <p role="status" className="sx-muted-text">
          Loading shares…
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="sx-alert is-danger">
          <p>{error.message}</p>
          {error.requestId &&
          !error.message.includes(`Request ID: ${error.requestId}`) ? (
            <p className="sx-alert-meta">Request ID: {error.requestId}</p>
          ) : null}
          <button
            type="button"
            className="sx-btn sx-btn-secondary sx-btn-sm"
            onClick={() => retryRef.current()}
          >
            Retry
          </button>
        </div>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <p className="sx-muted-text">No shares yet.</p>
      ) : null}
      {!loading && rows.length > 0 ? (
        <>
          <ul className="sx-share-list">
            {rows.map((row) => {
              const channel = row.channel ?? "share";
              const recipient =
                row.recipient_masked ??
                row.recipient ??
                row.email ??
                row.phone ??
                "—";
              const masked =
                recipient === "—"
                  ? recipient
                  : (row.recipient_masked ??
                    maskOutputRecipient(recipient, channel));
              return (
                <li key={row.id} className="sx-share-item">
                  <span className="sx-share-icon">
                    <StatusIcon status={row.status} />
                  </span>
                  <span className="sx-share-body">
                    <span className="sx-share-title">
                      <span className="sx-share-channel">{channel}</span>
                      <span className="sx-share-recipient">{masked}</span>
                    </span>
                    <span className="sx-cell-sub">
                      {row.created_at
                        ? (formatFinanceDateTime(row.created_at) ??
                          row.created_at)
                        : "—"}
                    </span>
                  </span>
                  <span className={`sx-status is-${row.status}`}>
                    <span className="sx-status-dot" aria-hidden="true" />
                    {row.status}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="sx-pagination sx-pagination-compact">
            {previous ? (
              <button
                type="button"
                className="sx-btn sx-btn-secondary sx-btn-sm"
                onClick={() => {
                  setLoading(true);
                  setError(undefined);
                  setCursor(previous);
                }}
              >
                <Icon name="chevron-left" />
                Previous
              </button>
            ) : null}
            {next ? (
              <button
                type="button"
                className="sx-btn sx-btn-secondary sx-btn-sm"
                onClick={() => {
                  setLoading(true);
                  setError(undefined);
                  setCursor(next);
                }}
              >
                Next
                <Icon name="chevron-right" />
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

function EmailDialog({
  companyId,
  documentId,
  documentType,
  defaultEmail,
  onClose,
}: {
  companyId: string;
  documentId: string;
  documentType: string;
  defaultEmail?: string | null;
  onClose: () => void;
}) {
  const [override, setOverride] = useState("");
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [uploadOutcome, setUploadOutcome] = useState<boolean | null>(null);
  const [queued, setQueued] = useState<SalesShare | null>(null);
  const [conflict, setConflict] = useState("");
  const [countdown, setCountdown] = useState<number | null>(null);
  const keyRef = useRef<string | null>(null);
  const addressRef = useRef<string>(override);

  const sendsPreviewPdf = documentType === "sales_invoice";
  const hasDefaultEmail = Boolean(defaultEmail?.trim());
  const allowOverride = !sendsPreviewPdf || !hasDefaultEmail;
  const effectiveAddress =
    (allowOverride ? override.trim() : "") || defaultEmail?.trim() || "";
  const hint =
    effectiveAddress && !isValidEmail(effectiveAddress)
      ? "Enter an address in name@example.com format."
      : "";
  const canSend = Boolean(effectiveAddress && isValidEmail(effectiveAddress));

  useEffect(() => {
    if (countdown === null || countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((value) => (value !== null && value > 0 ? value - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const queuedId = queued?.id;
  useEffect(() => {
    if (!queuedId) return;
    let elapsed = 0;
    let stopped = false;
    const controller = new AbortController();

    const poll = async () => {
      if (stopped) return;
      try {
        const source = await getSalesDataSource();
        const result = await source.shares(
          companyId,
          documentId,
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted || stopped) return;
        const latest =
          result.data.find((row) => row.id === queuedId) ?? result.data[0];
        if (latest && latest.status !== "queued") {
          setQueued(latest);
          stopped = true;
        }
      } catch {
        // Keep the polling cadence; a later poll can recover.
      }
    };

    const schedule = window.setInterval(() => {
      elapsed += 10;
      if (elapsed >= 300) {
        stopped = true;
        window.clearInterval(schedule);
        setMessage("Polling stopped after 5 minutes.");
        return;
      }
      void poll();
    }, 10000);

    const cleanup = () => {
      stopped = true;
      window.clearInterval(schedule);
      controller.abort();
    };
    return cleanup;
  }, [companyId, documentId, queuedId]);

  const submit = async () => {
    if (busy) return;
    setServerErrors([]);
    setConflict("");
    setMessage("");
    setUploadOutcome(null);

    setBusy(true);
    try {
      const source = await getSalesDataSource();
      if (sendsPreviewPdf) {
        const document = await source.get(companyId, documentId);
        const { pdfInput, seller } = await loadSalesPdfContext(
          document,
          companyId,
        );
        const html = await buildFrontendDocumentPdfHtml(
          pdfInput,
          seller,
          companyId,
        );
        const pdf = await generateFrontendPdfBlob(html);
        const filename = pdfFilename(
          document.document_number ?? document.number,
          "invoice",
        );
        const upload = await uploadGeneratedPdf(
          companyId,
          pdf,
          filename,
          "invoice",
          documentId,
          hasDefaultEmail ? undefined : effectiveAddress,
        );
        setUploadOutcome(upload.emailSent);
        setMessage(
          upload.emailSent
            ? "Invoice emailed with the print-preview layout."
            : "Preview PDF uploaded, but no email was sent because no recipient is available.",
        );
      } else {
        if (override.trim() !== addressRef.current) {
          addressRef.current = override.trim();
          keyRef.current = null;
        }
        if (!keyRef.current) keyRef.current = newIdempotencyKey();
        const result = await source.email(
          companyId,
          documentId,
          effectiveAddress ? { email: effectiveAddress } : {},
          keyRef.current,
        );
        setQueued(result);
        setMessage("Email queued.");
      }
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 409) {
          setConflict(getApiErrorMessage(caught));
          setMessage("");
        } else if (caught.status === 422) {
          setServerErrors(
            caught.errors.email ?? Object.values(caught.errors)[0] ?? [],
          );
        } else if (caught.status === 429) {
          setCountdown(caught.retryAfterSeconds ?? 0);
          setMessage("Too many requests. Retry later.");
        } else {
          setMessage(getApiErrorMessage(caught));
        }
        if (
          caught.status !== 429 &&
          caught.kind !== "network" &&
          caught.kind !== "timeout"
        ) {
          keyRef.current = null;
        }
      } else {
        setMessage(getApiErrorMessage(caught, "The email could not be sent."));
      }
    } finally {
      setBusy(false);
    }
  };

  const tryAgain = () => {
    keyRef.current = newIdempotencyKey();
    setQueued(null);
    setMessage("");
    void submit();
  };

  return (
    <div className="sx-modal-backdrop" role="presentation">
      <div
        className="sx-modal sx-email-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="email-title"
      >
        <div className="sx-modal-head">
          <span className="sx-modal-icon">
            <Icon name="mail" />
          </span>
          <div>
            <h2 id="email-title">Email document</h2>
            <p className="sx-muted-text">
              Send a PDF copy of this document to your customer.
            </p>
          </div>
        </div>
        <div className="sx-modal-body">
          <div className="sx-recipient">
            <span className="sx-recipient-label">Default recipient</span>
            <strong>
              {defaultEmail || "No email saved for this customer"}
            </strong>
          </div>
          <div className="sx-email-attachment">
            <Icon name="file" />
            <span>
              {sendsPreviewPdf
                ? "The invoice print-preview PDF will be attached"
                : "PDF document attached automatically"}
            </span>
          </div>
          <label className="sx-field">
            <span>Email override</span>
            <input
              type="email"
              aria-label="Email override"
              placeholder="name@example.com"
              value={override}
              disabled={!allowOverride}
              onChange={(event) => {
                setOverride(event.target.value);
                keyRef.current = null;
              }}
            />
            <small className={hint ? "sx-field-error" : "sx-field-hint"}>
              {hint ||
                (sendsPreviewPdf
                  ? hasDefaultEmail
                    ? "The preview-matched PDF will go to the customer's saved email."
                    : "Enter an email address; it will be used only if the customer has no saved email."
                  : defaultEmail
                    ? "Leave blank to use the default recipient."
                    : "Enter an email address to send this document.")}
            </small>
          </label>
          {serverErrors.map((item) => (
            <p className="sx-field-error" role="alert" key={item}>
              {item}
            </p>
          ))}
          {conflict ? (
            <div role="alert" className="sx-alert is-danger">
              <p>{conflict}</p>
              <button
                type="button"
                className="sx-btn sx-btn-secondary sx-btn-sm"
                onClick={() => {
                  keyRef.current = newIdempotencyKey();
                  setConflict("");
                }}
              >
                Start a new send
              </button>
            </div>
          ) : null}
          {message ? (
            <p
              role="status"
              className={`sx-alert ${
                uploadOutcome === true
                  ? "is-success"
                  : uploadOutcome === false
                    ? "is-warning"
                    : "is-info"
              }`}
            >
              {message}
            </p>
          ) : null}
          {countdown !== null && countdown > 0 ? (
            <p role="status" className="sx-alert is-warning">
              Retry available in {countdown} seconds.
            </p>
          ) : null}
          {queued ? (
            <p className="sx-alert is-success">
              Queued delivery: {queued.channel ?? "email"} — {queued.status}
            </p>
          ) : null}
          {queued?.status === "failed" ? (
            <div>
              <p>The email delivery failed.</p>
              <button
                type="button"
                className="sx-btn sx-btn-secondary sx-btn-sm"
                onClick={tryAgain}
              >
                Try again
              </button>
            </div>
          ) : null}
        </div>
        <div className="sx-modal-actions">
          <button
            type="button"
            className="sx-btn sx-btn-secondary"
            onClick={onClose}
          >
            Close
          </button>
          {conflict ? null : (
            <button
              type="button"
              className="sx-btn sx-btn-primary"
              disabled={
                busy || !canSend || (countdown !== null && countdown > 0)
              }
              onClick={() => void submit()}
            >
              {busy ? "Sending…" : "Send email"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ConversionDialog({
  source,
  target,
  companyId,
  onClose,
  onCreated,
}: {
  source: SalesDocument;
  target: string;
  companyId: string;
  onClose: () => void;
  onCreated: (document: SalesDocument) => void;
}) {
  const partial = target === "sales_return";
  const lines = source.lines ?? [];
  const [documentDate, setDocumentDate] = useState(source.document_date);
  const [dueDate, setDueDate] = useState(source.due_date ?? "");
  const [reference, setReference] = useState(source.reference ?? "");
  const [notes, setNotes] = useState(source.notes ?? "");
  const [chooseLines, setChooseLines] = useState(partial);
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      lines.map((line, index) => [
        line.id ?? String(index),
        partial ? "0" : (line.quantity ?? "0"),
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [summaryErrors, setSummaryErrors] = useState<string[]>([]);
  const [lineErrors, setLineErrors] = useState<Record<number, string[]>>({});
  const [conflict, setConflict] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const keyRef = useRef<string | null>(null);
  const payloadRef = useRef("");
  const busyRef = useRef(false);

  useEffect(() => {
    if (countdown === null || countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((value) => (value !== null && value > 0 ? value - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const submit = async () => {
    if (busyRef.current || !documentDate) return;
    setSummaryErrors([]);
    setLineErrors({});
    setMessage("");
    setConflict(false);
    if (target === "sales_invoice" && !dueDate) {
      setSummaryErrors(["Enter a due date."]);
      return;
    }
    const payload = buildConversionPayload({
      target,
      documentDate,
      dueDate,
      reference,
      notes,
      source,
      selectedQuantities: quantities,
      chooseLines,
    });
    const payloadFingerprint = JSON.stringify(payload);
    if (payloadRef.current !== payloadFingerprint || !keyRef.current) {
      keyRef.current = newIdempotencyKey();
      payloadRef.current = payloadFingerprint;
    }

    if (partial || chooseLines) {
      const invalid = lines.reduce<Record<number, string[]>>(
        (errors, line, index) => {
          const value = quantities[line.id ?? String(index)] ?? "0";
          const maximum = partial
            ? conversionSourceQuantity(line)
            : (line.quantity ?? "0");
          if (
            value !== "0" &&
            value !== "" &&
            !validConversionQuantity(value, maximum)
          ) {
            errors[index] = [
              `Enter a quantity greater than zero and no more than ${maximum} with up to three decimals.`,
            ];
          }
          return errors;
        },
        {},
      );
      const selectedCount = lines.filter((line, index) =>
        validConversionQuantity(
          quantities[line.id ?? String(index)] ?? "0",
          partial ? conversionSourceQuantity(line) : (line.quantity ?? "0"),
        ),
      ).length;
      if (Object.keys(invalid).length > 0 || selectedCount === 0) {
        setLineErrors(invalid);
        if (selectedCount === 0)
          setSummaryErrors([
            "Choose at least one line with a positive quantity.",
          ]);
        return;
      }
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const sourceApi = await getSalesDataSource();
      const created = await sourceApi.convert(
        companyId,
        source.id,
        payload,
        keyRef.current,
      );
      onCreated(created);
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 422) {
          const mapped: Record<number, string[]> = {};
          const general: string[] = [];
          for (const [field, errors] of Object.entries(caught.errors)) {
            const match = /^lines\.(\d+)\.(?:quantity|variant_id)$/.exec(field);
            if (match) mapped[Number(match[1])] = errors;
            else general.push(...errors);
          }
          setLineErrors(mapped);
          setSummaryErrors(
            general.length > 0
              ? general
              : [
                  getApiErrorMessage(
                    caught,
                    "Please review the highlighted information.",
                  ),
                ],
          );
        } else {
          setMessage(getApiErrorMessage(caught));
        }
        if (caught.status === 409) setConflict(true);
        if (caught.status === 429) setCountdown(caught.retryAfterSeconds ?? 0);
        if (caught.kind !== "network" && caught.kind !== "timeout")
          keyRef.current = null;
      } else {
        setMessage(errorText(caught));
        keyRef.current = null;
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="sx-modal-backdrop" role="presentation">
      <div
        className="sx-modal sales-conversion-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="conversion-title"
      >
        <div className="sx-modal-head">
          <span className="sx-modal-icon">
            <Icon name="convert" />
          </span>
          <div>
            <h2 id="conversion-title">{documentTypeLabel(target)}</h2>
            <p className="sx-muted-text">
              Create a draft from the source document.
            </p>
          </div>
        </div>
        <div className="sx-modal-body">
          <label className="sx-field">
            <span>Invoice Date</span>
            <input
              type="date"
              value={documentDate}
              onChange={(event) => setDocumentDate(event.target.value)}
            />
          </label>
          {!partial ? (
            <label className="sx-field">
              <span>Due date</span>
              <input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                required={target === "sales_invoice"}
              />
            </label>
          ) : null}
          <label className="sx-field">
            <span>Reference</span>
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </label>
          {!partial ? (
            <label className="sx-field">
              <span>Notes</span>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>
          ) : null}
          {!partial ? (
            <fieldset>
              <legend>Lines</legend>
              <label>
                <input
                  type="radio"
                  name="conversion-lines"
                  checked={!chooseLines}
                  onChange={() => setChooseLines(false)}
                />
                Copy all lines
              </label>
              <label>
                <input
                  type="radio"
                  name="conversion-lines"
                  checked={chooseLines}
                  onChange={() => setChooseLines(true)}
                />
                Choose lines and quantities
              </label>
            </fieldset>
          ) : (
            <p className="sx-field-hint">
              Choose quantities for the return from the source invoice.
            </p>
          )}
          {chooseLines || partial ? (
            <div className="sales-conversion-lines">
              {lines.map((line, index) => {
                const rowKey = line.id ?? String(index);
                const maximum = partial
                  ? conversionSourceQuantity(line)
                  : (line.quantity ?? "0");
                return (
                  <label key={rowKey} className="sx-field">
                    <span>
                      {line.variant?.name ??
                        line.description ??
                        line.variant_id ??
                        `Line ${index + 1}`}
                      {" — source quantity "}
                      {maximum}
                    </span>
                    <input
                      type="number"
                      min="0"
                      max={maximum}
                      step="0.001"
                      value={quantities[rowKey] ?? "0"}
                      aria-label={`Quantity for line ${index + 1}`}
                      onChange={(event) =>
                        setQuantities((current) => ({
                          ...current,
                          [rowKey]: event.target.value,
                        }))
                      }
                    />
                    {lineErrors[index]?.map((error) => (
                      <span className="sx-field-error" role="alert" key={error}>
                        {error}
                      </span>
                    ))}
                  </label>
                );
              })}
            </div>
          ) : null}
          {summaryErrors.length > 0 ? (
            <div role="alert" className="sx-alert is-danger">
              {summaryErrors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          ) : null}
          {message ? (
            <p role="alert" className="sx-alert is-danger">
              {message}
            </p>
          ) : null}
          {conflict ? (
            <button
              type="button"
              className="sx-btn sx-btn-secondary sx-btn-sm"
              onClick={() => {
                keyRef.current = null;
                payloadRef.current = "";
                setConflict(false);
              }}
            >
              Start a new conversion
            </button>
          ) : null}
          {countdown !== null && countdown > 0 ? (
            <p role="status" className="sx-alert is-warning">
              Retry available in {countdown} seconds.
            </p>
          ) : null}
        </div>
        <div className="sx-modal-actions">
          <button
            type="button"
            className="sx-btn sx-btn-secondary"
            onClick={onClose}
          >
            Close
          </button>
          {!conflict ? (
            <button
              type="button"
              className="sx-btn sx-btn-primary"
              disabled={
                busy || !documentDate || (countdown !== null && countdown > 0)
              }
              onClick={() => void submit()}
            >
              {busy ? "Creating…" : "Create draft"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function SalesDetailPage({ permissions, companyId, role }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [document, setDocument] = useState<SalesDocument | null>(null);
  const [financialYearsResult, setFinancialYearsResult] = useState<{
    companyId: string;
    years?: Array<{ id: string; name: string }>;
    error?: string;
  } | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [shareMenuHovered, setShareMenuHovered] = useState(false);
  const [shareMenuClickOpen, setShareMenuClickOpen] = useState(false);
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [whatsappError, setWhatsappError] = useState("");
  const [conversionTarget, setConversionTarget] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [cancelNotice, setCancelNotice] = useState("");
  const [cancelStatusCheckNeeded, setCancelStatusCheckNeeded] = useState(false);
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [issueNotice, setIssueNotice] = useState(() =>
    issueNoticeFromState(location.state),
  );
  const [issueConfirmationOpen, setIssueConfirmationOpen] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [downloadNotice, setDownloadNotice] = useState("");
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [adminIssueMismatch, setAdminIssueMismatch] = useState(false);
  const [requestError, setRequestError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [settledRequestKey, setSettledRequestKey] = useState<string | null>(
    null,
  );
  const documentRequestVersion = useRef(0);
  const requestKey = JSON.stringify([companyId, id ?? null]);
  const error = requestError?.key === requestKey ? requestError.message : "";
  const loading = settledRequestKey !== requestKey;
  const financialYearId = document?.financial_year_id;
  const embeddedFinancialYearName = objectRecord(
    document?.financial_year,
  )?.name;

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const requestVersion = ++documentRequestVersion.current;
    void getSalesDataSource()
      .then((source) => source.get(companyId, id, controller.signal))
      .then((result) => {
        if (
          !controller.signal.aborted &&
          requestVersion === documentRequestVersion.current
        )
          setDocument(result);
      })
      .catch((caught) => {
        if (
          !controller.signal.aborted &&
          requestVersion === documentRequestVersion.current
        )
          setRequestError({ key: requestKey, message: errorText(caught) });
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledRequestKey(requestKey);
      });
    return () => controller.abort();
  }, [companyId, id, requestKey]);

  useEffect(() => {
    if (
      !financialYearId ||
      (typeof embeddedFinancialYearName === "string" &&
        embeddedFinancialYearName.trim())
    ) {
      return;
    }

    const controller = new AbortController();
    void getFinancialYearsDataSource()
      .then((source) => source.list(companyId, controller.signal))
      .then((years) => {
        if (!controller.signal.aborted) {
          setFinancialYearsResult({
            companyId,
            years: years.map(({ id: yearId, name }) => ({
              id: yearId,
              name,
            })),
          });
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) {
          setFinancialYearsResult({
            companyId,
            error: errorText(caught),
          });
        }
      });
    return () => controller.abort();
  }, [companyId, financialYearId, embeddedFinancialYearName]);

  useEffect(() => {
    const onDocumentUpdated = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          companyId: string;
          document: SalesDocument;
        }>
      ).detail;
      if (detail?.companyId !== companyId || detail.document.id !== id) return;
      documentRequestVersion.current += 1;
      setDocument(detail.document);
      setRequestError(null);
      setSettledRequestKey(requestKey);
    };
    window.addEventListener(salesDocumentUpdatedEventName, onDocumentUpdated);
    return () =>
      window.removeEventListener(
        salesDocumentUpdatedEventName,
        onDocumentUpdated,
      );
  }, [companyId, id, requestKey]);

  if (loading)
    return (
      <section className="sales-page sx">
        <div className="sx-empty sx-card" role="status">
          Loading document…
        </div>
      </section>
    );
  if (error)
    return (
      <section className="sales-page sx">
        <div className="sx-empty sx-card" role="alert">
          <span className="sx-empty-icon is-danger">
            <Icon name="alert" />
          </span>
          <h2>Document unavailable</h2>
          <p>{error}</p>
        </div>
      </section>
    );
  if (!document)
    return (
      <section className="sales-page sx">
        <div className="sx-empty sx-card" role="alert">
          <span className="sx-empty-icon is-danger">
            <Icon name="alert" />
          </span>
          <h2>Document unavailable</h2>
          <p>404: The document was not found.</p>
        </div>
      </section>
    );
  const downloadable =
    document.status === "issued" && can("output.view", permissions);
  const canManage = can("sales.manage", permissions);
  const canEmail = can("output.manage", permissions);
  const targets = validSalesConversionTargets(document, canManage);

  const download = async () => {
    if (!id || downloadBusy) return;
    setDownloadBusy(true);
    let pdfGenerated = false;
    let uploadStarted = false;
    const shouldUpload = document.document_type === "sales_invoice";
    try {
      setDownloadError("");
      setDownloadNotice("");
      const { pdfInput, seller } = await loadSalesPdfContext(
        document,
        companyId,
      );
      const html = await buildFrontendDocumentPdfHtml(
        pdfInput,
        seller,
        companyId,
      );
      if (shouldUpload) {
        const pdf = await generateFrontendPdfBlob(html);
        pdfGenerated = true;
        await printHtmlDocument(html);
        uploadStarted = true;
        const filename = pdfFilename(
          document.document_number ?? document.number,
          "invoice",
        );
        const upload = await uploadGeneratedPdf(
          companyId,
          pdf,
          filename,
          "invoice",
          document.id,
        );
        setDownloadNotice(
          upload.emailSent
            ? "Invoice PDF uploaded and emailed."
            : "PDF uploaded; no email was sent because no recipient is available",
        );
      } else {
        await printHtmlDocument(html);
      }
    } catch (caught) {
      setDownloadError(
        `Could not ${uploadStarted ? "upload" : pdfGenerated ? "prepare preview" : "generate"} invoice PDF: ${errorText(caught)}`,
      );
    } finally {
      setDownloadBusy(false);
    }
  };

  const issueDraft = () => {
    if (
      !id ||
      !canManage ||
      issueBusy ||
      document.status !== "draft" ||
      document.document_type === "delivery_challan"
    )
      return;
    if (document.approval_status === "pending") {
      setIssueNotice("This invoice is pending approval.");
      return;
    }
    setIssueConfirmationOpen(true);
  };

  const confirmIssueDraft = async () => {
    if (
      !id ||
      !canManage ||
      issueBusy ||
      document.status !== "draft" ||
      document.document_type === "delivery_challan" ||
      document.approval_status === "pending"
    )
      return;
    setIssueBusy(true);
    setIssueError("");
    setIssueNotice("");
    try {
      const source = await getSalesDataSource();
      const warehouseId = document.warehouse_id ?? document.warehouse?.id;
      const attempt = await issueAndReconcile(
        () =>
          warehouseId
            ? source.issue(companyId, id, warehouseId)
            : source.issue(companyId, id),
        (signal) => source.get(companyId, id, signal),
      );
      if (attempt.status === "unconfirmed") {
        if (attempt.currentDocument) setDocument(attempt.currentDocument);
        setIssueError(issueOutcomeError(attempt));
        return;
      }
      setDocument(attempt.document);
      if (attempt.status === "pending" && expectsDirectIssue(role)) {
        setAdminIssueMismatch(true);
        setIssueError(unexpectedApprovalForDirectIssuer);
      } else if (attempt.status === "issued") {
        setIssueNotice(
          "Invoice successfully generated! Your billing process is complete.",
        );
      } else if (attempt.approvalId) {
        setIssueNotice(
          `Issue request #${attempt.approvalId} submitted; this invoice is pending approval.`,
        );
      } else {
        setIssueNotice("This invoice is pending approval.");
      }
    } catch (caught) {
      setIssueError(errorText(caught));
    } finally {
      setIssueBusy(false);
      setIssueConfirmationOpen(false);
    }
  };

  const shareViaWhatsApp = async () => {
    if (!id || !isValidPhone(whatsappPhone)) return;
    setWhatsappError("");
    try {
      const source = await getSalesDataSource();
      const result = await source.whatsapp(
        companyId,
        id,
        whatsappPhone.trim() || undefined,
      );
      if (!isValidWhatsAppUrl(result.url)) {
        setWhatsappError("The server returned an invalid WhatsApp link.");
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (caught) {
      setWhatsappError(errorText(caught));
    }
  };

  const cancelDocument = async () => {
    if (
      !id ||
      !canManage ||
      cancelBusy ||
      document.status !== "issued" ||
      (document.document_type === "sales_invoice" &&
        invoicePaymentStatus(document) !== "Unpaid") ||
      !["sales_invoice", "sales_quote", "sales_order"].includes(
        document.document_type,
      )
    )
      return;
    setCancelBusy(true);
    setCancelError("");
    setCancelNotice("");
    setCancelStatusCheckNeeded(false);
    try {
      const source = await getSalesDataSource();
      const attempt = await cancelAndReconcile(
        () => source.cancel(companyId, id),
        () => source.get(companyId, id),
      );
      if (attempt.status === "cancelled") {
        setDocument(attempt.document);
        setCancelOpen(false);
        setCancelStatusCheckNeeded(false);
        setCancelNotice(
          cancellationSuccessMessage(attempt.document, attempt.reconciled),
        );
      } else {
        if (attempt.status === "failed") setDocument(attempt.document);
        setCancelError(attempt.message);
        setCancelStatusCheckNeeded(attempt.status === "unverified");
      }
    } catch (caught) {
      setCancelError(errorText(caught));
    } finally {
      setCancelBusy(false);
    }
  };
  const verifyDocumentCancellation = async () => {
    if (!id || !canManage || cancelBusy || !cancelStatusCheckNeeded) return;
    setCancelBusy(true);
    setCancelError("");
    try {
      const source = await getSalesDataSource();
      const current = await source.get(companyId, id);
      setDocument(current);
      setCancelStatusCheckNeeded(false);
      if (current.status === "cancelled") {
        setCancelOpen(false);
        setCancelNotice(cancellationSuccessMessage(current, true));
      } else {
        const status =
          current.status[0].toUpperCase() + current.status.slice(1);
        setCancelError(`Current status: ${status}.`);
      }
    } catch (caught) {
      setCancelError(
        `Status check failed: ${errorText(caught)} Current status is unknown. Check before retrying.`,
      );
      setCancelStatusCheckNeeded(true);
    } finally {
      setCancelBusy(false);
    }
  };

  const canCancel =
    document.status === "issued" &&
    canManage &&
    ["sales_invoice", "sales_quote", "sales_order"].includes(
      document.document_type,
    ) &&
    (document.document_type !== "sales_invoice" ||
      invoicePaymentStatus(document) === "Unpaid");
  const hasOutputActions = downloadable || canEmail;
  const showActions =
    document.status === "issued" && (hasOutputActions || canManage);
  const documentNumber =
    document.document_number ??
    document.number ??
    (document.approval_status === "pending" && !adminIssueMismatch
      ? "Pending Approval"
      : "Draft");
  const partyName = document.party?.display_name ?? document.party_id;
  const financialYearName =
    (typeof embeddedFinancialYearName === "string"
      ? embeddedFinancialYearName.trim()
      : "") ||
    (financialYearsResult?.companyId === companyId
      ? financialYearsResult.years?.find(
          (year) => year.id === document.financial_year_id,
        )?.name
      : undefined);
  const { rows: totalRows, grandTotal: headlineTotal } =
    invoiceSummary(document);
  const invoiceTaxRows =
    document.document_type === "sales_invoice"
      ? [
          {
            label: "TDS",
            value: document.totals?.tds_amount ?? document.tds_total,
          },
          {
            label: "TCS",
            value: document.totals?.tcs_amount ?? document.tcs_total,
          },
        ].filter(
          (row): row is { label: string; value: string } =>
            typeof row.value === "string" &&
            row.value.trim() !== "" &&
            compareMoney(row.value, "0.00") !== 0,
        )
      : [];
  const paidAmount = document.paid_amount ?? "0.00";
  const invoiceBalance =
    document.balance !== undefined && document.balance !== null
      ? document.balance
      : null;
  const invoicePaidStatus = invoicePaymentStatusLabel(document);
  const canRecordReceipt =
    document.document_type === "sales_invoice" &&
    document.status === "issued" &&
    invoiceBalance !== null &&
    compareMoney(invoiceBalance, "0") > 0 &&
    can("payment.manage", permissions);

  return (
    <section className="sales-page sx">
      <nav className="sx-breadcrumb" aria-label="Breadcrumb">
        <Link to="/invoices">
          <Icon name="back" />
          Invoices
        </Link>
      </nav>
      <header className="sx-header">
        <div className="sx-title-block">
          <div className="sx-title-row">
            <h2>{documentNumber}</h2>
            <StatusChip
              status={document.status}
              approvalStatus={
                adminIssueMismatch ? null : document.approval_status
              }
            />
          </div>
          <p className="sx-subtitle">
            {documentTypeLabel(document.document_type)} for {partyName}
          </p>
        </div>
        <div className="sx-actions">
          {showActions ? (
            <details
              className="sx-menu"
              open={shareMenuHovered || shareMenuClickOpen}
              onMouseEnter={() => setShareMenuHovered(true)}
              onMouseLeave={() => setShareMenuHovered(false)}
            >
              <summary
                className="sx-btn sx-btn-secondary"
                onClick={(event) => {
                  event.preventDefault();
                  setShareMenuClickOpen((open) => !open);
                }}
              >
                <Icon name="share" />
                {hasOutputActions ? "Share" : "Actions"}
                <Icon name="chevron-down" />
              </summary>
              <div className="sx-menu-content">
                {downloadable ? (
                  <button
                    type="button"
                    className="sx-menu-item"
                    disabled={downloadBusy}
                    onClick={() => void download()}
                  >
                    <Icon name="download" />
                    {downloadBusy ? "Preparing PDF…" : "Download PDF"}
                  </button>
                ) : null}
                {canEmail ? (
                  <button
                    type="button"
                    className="sx-menu-item"
                    onClick={() => setEmailOpen(true)}
                  >
                    <Icon name="mail" />
                    Email document
                  </button>
                ) : null}
                {downloadable ? (
                  <div className="sx-menu-section">
                    <label className="sx-field">
                      <span>WhatsApp phone override</span>
                      <input
                        placeholder="+91 98765 43210"
                        value={whatsappPhone}
                        onChange={(event) =>
                          setWhatsappPhone(event.target.value)
                        }
                      />
                    </label>
                    {!isValidPhone(whatsappPhone) ? (
                      <p className="sx-field-error" role="alert">
                        Use digits and an optional leading + only.
                      </p>
                    ) : null}
                    <button
                      type="button"
                      className="sx-menu-item"
                      disabled={!isValidPhone(whatsappPhone)}
                      onClick={() => void shareViaWhatsApp()}
                    >
                      <Icon name="chat" />
                      Share via WhatsApp
                    </button>
                    <p className="sx-field-hint">
                      This only opens WhatsApp. Nothing is sent until you send
                      it there.
                    </p>
                    {whatsappError ? (
                      <p className="sx-field-error" role="alert">
                        {whatsappError}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {targets.map((target) => (
                  <button
                    key={target}
                    type="button"
                    className="sx-menu-item"
                    onClick={() => setConversionTarget(target)}
                  >
                    <Icon name="convert" />
                    {target === "sales_return"
                      ? "Create return"
                      : `Convert to ${documentTypeLabel(target).toLowerCase()}`}
                  </button>
                ))}
                {canCancel ? (
                  <button
                    type="button"
                    className="sx-menu-item"
                    onClick={() => {
                      if (!cancelStatusCheckNeeded) {
                        setCancelError("");
                        setCancelNotice("");
                      }
                      setCancelOpen(true);
                    }}
                  >
                    <Icon name="trash" />
                    {document.document_type === "sales_invoice"
                      ? "Cancel Invoice"
                      : "Cancel Document"}
                  </button>
                ) : null}
                {canManage && document.document_type === "sales_return" ? (
                  <p className="sx-field-hint">
                    Issued returns cannot be cancelled.
                  </p>
                ) : null}
              </div>
            </details>
          ) : null}
          {canManage &&
          document.status === "draft" &&
          document.document_type !== "delivery_challan" &&
          document.document_type !== "sales_return" ? (
            <button
              type="button"
              className="sx-btn sx-btn-primary"
              disabled={issueBusy || document.approval_status === "pending"}
              onClick={() => void issueDraft()}
            >
              {adminIssueMismatch
                ? "Issue Unavailable"
                : issueBusy
                  ? "Issuing…"
                  : "Issue Invoice"}
            </button>
          ) : null}
          {canManage && canEditSalesDocument(document) ? (
            <button
              type="button"
              className="sx-btn sx-btn-secondary"
              onClick={() => navigate(`/invoices/${document.id}/edit`)}
            >
              <Icon name="edit" />
              {document.document_type === "sales_invoice"
                ? "Edit Invoice"
                : "Edit Draft"}
            </button>
          ) : null}
          {canRecordReceipt ? (
            <button
              type="button"
              className="sx-btn sx-btn-primary"
              onClick={() => setReceiptOpen(true)}
            >
              Record Payment
            </button>
          ) : can("payment.manage", permissions) &&
            document.document_type === "sales_invoice" &&
            document.status === "draft" ? (
            <button
              type="button"
              className="sx-btn sx-btn-primary"
              disabled
              title="Issue the invoice before recording a payment."
            >
              Record Payment
            </button>
          ) : null}
        </div>
      </header>
      {can("payment.manage", permissions) &&
      document.document_type === "sales_invoice" &&
      document.status === "draft" ? (
        <p className="sx-field-hint" role="note">
          Issue this invoice first to record a payment.
        </p>
      ) : null}
      <MockModeBanner />
      {issueNotice ? (
        <p className="sx-alert is-warning" role="status">
          <span>{issueNotice}</span>
          {issueNotice ===
          "Invoice successfully generated! Your billing process is complete." ? (
            <>
              {" "}
              <span>Thanks for issuing this invoice.</span>
            </>
          ) : null}
        </p>
      ) : document.approval_status === "pending" && !adminIssueMismatch ? (
        <p className="sx-alert is-warning" role="status">
          This invoice is pending approval.
        </p>
      ) : null}
      {issueError ? (
        <p className="sx-alert is-danger" role="alert">
          Could not issue invoice: {issueError}
        </p>
      ) : null}
      {cancelNotice ? (
        <p className="sx-alert is-success" role="status">
          {cancelNotice}
        </p>
      ) : null}
      {!cancelOpen && cancelError ? (
        <div className="sx-alert is-danger" role="alert">
          <strong>Cancellation failed.</strong>
          <span>{cancelError}</span>
          {cancelStatusCheckNeeded ? (
            <button
              type="button"
              className="sx-btn sx-btn-secondary"
              disabled={cancelBusy}
              onClick={() => void verifyDocumentCancellation()}
            >
              {cancelBusy ? "Checking status…" : "Check document status"}
            </button>
          ) : null}
        </div>
      ) : null}
      {downloadError ? (
        <p className="sx-alert is-danger" role="alert">
          {downloadError}
        </p>
      ) : null}
      {downloadNotice ? (
        <p className="sx-alert" role="status">
          {downloadNotice}
        </p>
      ) : null}
      <div className="sx-detail-layout">
        <div className="sx-detail-main">
          <div className="sx-card">
            <div className="sx-detail-top">
              <div className="sx-bill-to">
                <span className="sx-label">Party Name</span>
                <div className="sx-party sx-party-lg">
                  <span className="sx-avatar sx-avatar-lg" aria-hidden="true">
                    {initials(String(partyName))}
                  </span>
                  <div>
                    <strong className="sx-party-name">{partyName}</strong>
                    {document.party?.email ? (
                      <span className="sx-cell-sub">
                        {document.party.email}
                      </span>
                    ) : null}
                  </div>
                </div>
                {document.party_id && can("payment.view", permissions) ? (
                  <Link
                    className="sx-btn sx-btn-secondary sx-view-receipts"
                    aria-label="View receipts for this customer"
                    to={`/money/receipts?party_id=${encodeURIComponent(document.party_id)}`}
                  >
                    <Icon name="file" />
                    View receipts
                    <Icon name="chevron-right" />
                  </Link>
                ) : null}
              </div>
              <dl className="sx-facts">
                <div>
                  <dt>Invoice Date</dt>
                  <dd>{formatDisplayDate(document.document_date)}</dd>
                </div>
                <div>
                  <dt>Due Date</dt>
                  <dd>
                    {document.due_date
                      ? formatDisplayDate(document.due_date)
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Place of Supply</dt>
                  <dd>{document.place_of_supply ?? "—"}</dd>
                </div>
                <div>
                  <dt>Supply Category</dt>
                  <dd className="sx-capitalize">
                    {document.supply_category ?? "domestic"}
                  </dd>
                </div>
                <div>
                  <dt>Financial Year</dt>
                  <dd>
                    {financialYearName ?? document.financial_year_id ?? "—"}
                  </dd>
                  {financialYearsResult?.companyId === companyId &&
                  financialYearsResult.error ? (
                    <small role="alert">
                      Could not load the financial year name:{" "}
                      {financialYearsResult.error}
                    </small>
                  ) : null}
                </div>
                {document.reference ? (
                  <div>
                    <dt>Reference</dt>
                    <dd>{document.reference}</dd>
                  </div>
                ) : null}
                {invoiceBalance !== null ? (
                  <div>
                    <dt>Paid</dt>
                    <dd>{formatIndianRupees(paidAmount)}</dd>
                  </div>
                ) : null}
                {invoiceBalance !== null ? (
                  <div>
                    <dt>Balance</dt>
                    <dd>{formatIndianRupees(invoiceBalance)}</dd>
                  </div>
                ) : null}
                {invoicePaidStatus ? (
                  <div>
                    <dt>Payment Status</dt>
                    <dd
                      className={`status-chip invoice-payment-status ${invoicePaidStatus.toLowerCase().replaceAll(" ", "-")}`}
                    >
                      {invoicePaidStatus === "Paid"
                        ? "✓"
                        : invoicePaidStatus === "Partially paid"
                          ? "◐"
                          : "○"}{" "}
                      {invoicePaidStatus}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </div>
          <SalesRelationships document={document} />
          <div className="sx-card sx-table-card">
            <div className="sx-card-head sx-card-head-padded">
              <h2>Lines</h2>
              <span className="sx-muted-text">
                {document.lines?.length ?? 0}{" "}
                {(document.lines?.length ?? 0) === 1 ? "item" : "items"}
              </span>
            </div>
            <div className="sx-table-scroll" tabIndex={0}>
              <table className="sx-table sx-table-lines">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>HSN/SAC</th>
                    <th>Quantity</th>
                    <th className="number-cell">Unit Price</th>
                    <th className="number-cell">Discount</th>
                    <th className="number-cell">Taxable Value</th>
                    <th className="number-cell">CGST</th>
                    <th className="number-cell">SGST</th>
                    <th className="number-cell">IGST</th>
                    <th className="number-cell">Cess</th>
                    <th className="number-cell">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {document.lines?.map((line, index) => (
                    <tr key={line.id ?? index}>
                      <td>
                        <div className="sx-doc-cell">
                          <span className="sx-item-name">
                            {line.item_name ??
                              line.variant?.name ??
                              line.description ??
                              line.variant_id ??
                              "Line"}
                          </span>
                          {(line.item_name || line.variant?.name) &&
                          line.description ? (
                            <span className="sx-cell-sub">
                              {line.description}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>{line.hsn_sac_code ?? "—"}</td>
                      <td>
                        {line.quantity ?? "—"} {line.unit ?? ""}
                      </td>
                      <td className="number-cell">{line.unit_price ?? "—"}</td>
                      <td className="number-cell">
                        {line.discount_percent ?? "0.00"}%
                      </td>
                      <td className="number-cell">
                        {line.taxable_value ?? "—"}
                      </td>
                      <td className="number-cell">{line.cgst_amount ?? "—"}</td>
                      <td className="number-cell">{line.sgst_amount ?? "—"}</td>
                      <td className="number-cell">{line.igst_amount ?? "—"}</td>
                      <td className="number-cell">{line.cess_amount ?? "—"}</td>
                      <td className="number-cell sx-amount-cell">
                        {line.line_total ?? line.total ?? "—"}
                      </td>
                    </tr>
                  ))}
                  {invoiceTaxRows.map((tax) => (
                    <tr className="sx-invoice-tax-row" key={tax.label}>
                      <td colSpan={10}>{tax.label} (invoice-level)</td>
                      <td className="number-cell sx-amount-cell">
                        {tax.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {document.notes || document.terms ? (
            <div className="sx-card sx-document-notes">
              {document.notes ? (
                <section className="sx-document-note">
                  <span className="sx-label">Notes</span>
                  <p className="sx-notes-text">{document.notes}</p>
                </section>
              ) : null}
              {document.terms ? (
                <section className="sx-document-note">
                  <span className="sx-label">Terms and Conditions</span>
                  <p className="sx-notes-text">{document.terms}</p>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
        <aside className="sx-detail-side">
          <div className="sx-card sx-totals invoice-summary-card">
            <h2>Invoice Summary</h2>
            {totalRows.map((total) => (
              <div className="sx-totals-row" key={total.label}>
                <span>{total.label}</span>
                <strong>
                  {total.isText ? total.value : formatIndianRupees(total.value)}
                </strong>
              </div>
            ))}
            {headlineTotal !== undefined ? (
              <div className="sx-totals-grand">
                <span>Grand total</span>
                <strong>{formatIndianRupees(headlineTotal)}</strong>
              </div>
            ) : null}
          </div>
          {targets.length > 0 && canManage ? (
            <div className="sx-card">
              <h2>Convert to</h2>
              <div className="sx-convert-list">
                {targets.map((target) => (
                  <button
                    key={target}
                    type="button"
                    className="sx-convert-item"
                    onClick={() => setConversionTarget(target)}
                  >
                    <Icon name="convert" />
                    <span>{documentTypeLabel(target)}</span>
                    <Icon name="chevron-right" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {document.status === "issued" && downloadable ? (
            <SharesList companyId={companyId} documentId={document.id} />
          ) : null}
        </aside>
      </div>
      {emailOpen ? (
        <EmailDialog
          companyId={companyId}
          documentId={document.id}
          documentType={document.document_type}
          defaultEmail={document.party?.email}
          onClose={() => setEmailOpen(false)}
        />
      ) : null}
      {receiptOpen ? (
        <InvoiceReceiptDrawer
          document={document}
          companyId={companyId}
          permissions={permissions}
          onClose={() => setReceiptOpen(false)}
        />
      ) : null}
      {conversionTarget ? (
        <ConversionDialog
          source={document}
          target={conversionTarget}
          companyId={companyId}
          onClose={() => setConversionTarget(null)}
          onCreated={(created) => navigate(`/invoices/${created.id}/edit`)}
        />
      ) : null}
      {issueConfirmationOpen ? (
        <SalesConfirmationDialog
          title={
            document.document_type === "sales_invoice"
              ? "Would you like to proceed with issuing this invoice?"
              : "Issue this document?"
          }
          description={
            document.document_type === "sales_invoice" ? (
              <InvoiceIssuanceConfirmationMessage />
            ) : (
              "Issuing assigns a permanent number, posts accounting entries, and locks this document. The number cannot be reused."
            )
          }
          cancelLabel="Keep draft"
          confirmLabel={
            document.document_type === "sales_invoice"
              ? "Issue Invoice"
              : "Issue document"
          }
          busyLabel="Issuing…"
          busy={issueBusy}
          onCancel={() => setIssueConfirmationOpen(false)}
          onConfirm={() => void confirmIssueDraft()}
        />
      ) : null}
      {cancelOpen ? (
        <div className="sx-modal-backdrop" role="presentation">
          <div
            className="sx-modal sx-cancel-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-sales-title"
          >
            <div className="sx-modal-head">
              <span className="sx-modal-icon">
                <Icon name="alert" />
              </span>
              <div>
                <h2 id="cancel-sales-title">
                  {document.document_type === "sales_invoice"
                    ? "Cancel this invoice?"
                    : "Cancel this document?"}
                </h2>
                <p className="sx-muted-text">
                  <CancellationConfirmationMessage document={document} />
                </p>
              </div>
            </div>
            {cancelError ? (
              <div className="sx-modal-body">
                <p role="alert" className="sx-alert is-danger">
                  <strong>Cancellation failed.</strong>
                  <span>{cancelError}</span>
                </p>
              </div>
            ) : null}
            <div className="sx-modal-actions">
              <button
                type="button"
                className="sx-btn sx-btn-secondary"
                disabled={cancelBusy}
                onClick={() => {
                  setCancelOpen(false);
                }}
              >
                {document.document_type === "sales_invoice"
                  ? "Keep invoice"
                  : "Keep document"}
              </button>
              {cancelStatusCheckNeeded ? (
                <button
                  type="button"
                  className="sx-btn sx-btn-secondary"
                  disabled={cancelBusy}
                  onClick={() => void verifyDocumentCancellation()}
                >
                  {cancelBusy ? "Checking status…" : "Check document status"}
                </button>
              ) : null}
              <button
                type="button"
                className="sx-btn sx-btn-danger"
                disabled={
                  cancelBusy ||
                  cancelStatusCheckNeeded ||
                  document.status !== "issued"
                }
                onClick={() => void cancelDocument()}
              >
                {cancelBusy
                  ? cancelStatusCheckNeeded
                    ? "Checking status…"
                    : "Cancelling…"
                  : cancelStatusCheckNeeded
                    ? "Check status before retrying"
                    : document.status === "issued"
                      ? "Confirm cancellation"
                      : "Cancellation unavailable"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function SalesRelationships({ document }: { document: SalesDocument }) {
  const source = document.source_document;
  const derived =
    document.derived_documents ?? document.converted_documents ?? [];
  const sourceObjectId =
    source && (typeof source.id === "string" || typeof source.id === "number")
      ? String(source.id)
      : undefined;
  const sourceId = document.source_document_id ?? sourceObjectId;
  if (!sourceId && derived.length === 0) return null;
  return (
    <div className="sx-card sales-relationships">
      <h2>Related documents</h2>
      {sourceId ? (
        <p>
          Source:{" "}
          <Link to={`/invoices/${sourceId}`}>
            {String(
              (source &&
                (source.document_number ?? source.number ?? source.id)) ||
                sourceId,
            )}
          </Link>
        </p>
      ) : null}
      {derived.map((item) => {
        const relatedId =
          typeof item.id === "string" || typeof item.id === "number"
            ? String(item.id)
            : undefined;
        if (!relatedId) return null;
        const label = item.document_number ?? item.number ?? relatedId;
        return (
          <p key={relatedId}>
            Related: <Link to={`/invoices/${relatedId}`}>{String(label)}</Link>
          </p>
        );
      })}
    </div>
  );
}

export function SalesBuilderPage({ permissions, companyId, role }: Props) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestedType = searchParams.get("type");
  const initialType = isSalesDocumentCreationType(requestedType)
    ? requestedType
    : "sales_invoice";
  const [documentType, setDocumentType] =
    useState<SalesDocument["document_type"]>(initialType);
  const documentTypeOptions = isSalesDocumentCreationType(documentType)
    ? salesDocumentCreationTypes
    : [...salesDocumentCreationTypes, documentType];
  const listPath = `/invoices?document_type=${encodeURIComponent(documentType)}`;
  const [documentDate, setDocumentDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [copyType, setCopyType] = useState<
    "original" | "duplicate" | "triplicate"
  >("original");
  const [dueDate, setDueDate] = useState("");
  const [partyId, setPartyId] = useState("");
  const [customerDrawerOpen, setCustomerDrawerOpen] = useState(false);
  const closeCustomerDrawer = useCallback(
    () => setCustomerDrawerOpen(false),
    [],
  );
  const [partyCatalog, setPartyCatalog] = useState<{
    companyId: string;
    status: "loading" | "ready" | "error";
    parties: Party[];
  }>({ companyId: "", status: "loading", parties: [] });
  const parties =
    partyCatalog.companyId === companyId ? partyCatalog.parties : [];
  const partiesLoading =
    partyCatalog.companyId !== companyId || partyCatalog.status === "loading";
  const [partyQuery, setPartyQuery] = useState("");
  const [partyPickerOpen, setPartyPickerOpen] = useState(false);
  const [activePartyIndex, setActivePartyIndex] = useState(-1);
  const partyPickerRef = useRef<HTMLDivElement>(null);
  const partySearchRef = useRef<HTMLInputElement>(null);
  const [partyOutstanding, setPartyOutstanding] = useState<{
    companyId: string;
    asOfDate: string;
    requestId: number;
    status: "ready" | "error";
    balances: Record<string, string>;
    invoices: OutstandingRow[];
    error?: string;
  }>({
    companyId: "",
    asOfDate: "",
    requestId: -1,
    status: "ready",
    balances: {},
    invoices: [],
  });
  const [outstandingReload, setOutstandingReload] = useState(0);
  const canViewOutstanding = can("payment.view", permissions);
  const outstandingAsOfDate =
    documentDate || new Date().toISOString().slice(0, 10);
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [supplyCategory, setSupplyCategory] = useState<
    "domestic" | "export" | "sez"
  >("domestic");
  const [warehouseId, setWarehouseId] = useState("");
  const [reference, setReference] = useState("");
  const [invoiceTextState, setInvoiceTextState] = useState({
    companyId,
    notes: "",
    terms: "",
  });
  const notes =
    invoiceTextState.companyId === companyId ? invoiceTextState.notes : "";
  const terms =
    invoiceTextState.companyId === companyId ? invoiceTextState.terms : "";
  const setNotes = useCallback(
    (value: string) =>
      setInvoiceTextState((current) => ({
        companyId,
        notes: value,
        terms: current.companyId === companyId ? current.terms : "",
      })),
    [companyId],
  );
  const setTerms = useCallback(
    (value: string) =>
      setInvoiceTextState((current) => ({
        companyId,
        notes: current.companyId === companyId ? current.notes : "",
        terms: value,
      })),
    [companyId],
  );
  const notesEditedRef = useRef(false);
  const termsEditedRef = useRef(false);
  const defaultsCompanyRef = useRef(companyId);
  const [financialYearId, setFinancialYearId] = useState("");
  const [years, setYears] = useState<Array<{ id: string; name?: string }>>([]);
  const [yearsLoading, setYearsLoading] = useState(true);
  const [yearsLoadFailed, setYearsLoadFailed] = useState(false);
  const [warehouses, setWarehouses] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [productCatalog, setProductCatalog] = useState<{
    companyId: string;
    products: ProductListItem[];
  }>({ companyId: "", products: [] });
  const products =
    productCatalog.companyId === companyId
      ? productCatalog.products
      : noProducts;
  const [variantCache, setVariantCache] = useState<{
    companyId: string;
    products: Record<string, SalesVariant[]>;
  }>({ companyId: "", products: {} });
  const [taxRateCatalog, setTaxRateCatalog] = useState<{
    companyId: string;
    rates: TaxRate[];
    error?: string;
  }>({ companyId: "", rates: [] });
  const taxRateResult =
    taxRateCatalog.companyId === companyId ? taxRateCatalog : null;
  const taxRates = taxRateResult?.rates ?? noTaxRates;
  const gstRates = useMemo(
    () => taxRates.filter((rate) => rate.type === "gst"),
    [taxRates],
  );
  const [withholdingTax, setWithholdingTax] = useState<{
    type: "tds" | "tcs";
    rateId: string;
  } | null>(null);
  const withholdingTaxRates = withholdingTax
    ? taxRates.filter((rate) => rate.type === withholdingTax.type)
    : noTaxRates;
  const selectedWithholdingTaxRate = withholdingTax
    ? withholdingTaxRates.find((rate) => rate.id === withholdingTax.rateId)
    : undefined;
  const lineTaxRateId = (line: LineDraft) => taxRateIdForLine(line, gstRates);
  const variantsByProduct =
    variantCache.companyId === companyId ? variantCache.products : noVariants;
  const [lines, setLines] = useState<LineDraft[]>([{ ...emptyLine }]);
  const [tdsPreviewState, setTdsPreviewState] = useState<{
    key: string;
    status: "loading" | "ready" | "error";
    data?: SalesTdsPreview;
    error?: string;
  } | null>(null);
  const [tcsPreviewState, setTcsPreviewState] = useState<{
    key: string;
    status: "loading" | "ready" | "error";
    data?: SalesTcsPreview;
    error?: string;
  } | null>(null);
  const tdsPreviewInput = useMemo<SalesTdsPreviewInput | null>(() => {
    if (
      id ||
      documentType !== "sales_invoice" ||
      withholdingTax?.type !== "tds" ||
      !withholdingTax.rateId
    ) {
      return null;
    }
    return {
      document_date: documentDate,
      tds_rate_id: withholdingTax.rateId,
      supply_category: supplyCategory,
      lines: lines.map((line) => manualLineInput(line, gstRates)),
      addons: [],
    };
  }, [
    documentDate,
    documentType,
    gstRates,
    id,
    lines,
    supplyCategory,
    withholdingTax,
  ]);
  const tdsPreviewKey = tdsPreviewInput
    ? JSON.stringify([companyId, tdsPreviewInput])
    : null;
  useEffect(() => {
    if (!tdsPreviewInput || !tdsPreviewKey) return undefined;
    const controller = new AbortController();
    const requestKey = tdsPreviewKey;
    const timeout = window.setTimeout(() => {
      setTdsPreviewState({ key: requestKey, status: "loading" });
      void getSalesDataSource()
        .then((source) =>
          source.previewTds(companyId, tdsPreviewInput, controller.signal),
        )
        .then((data) => {
          if (!controller.signal.aborted) {
            setTdsPreviewState({ key: requestKey, status: "ready", data });
          }
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          const validationMessages =
            caught instanceof ApiError
              ? Object.values(caught.errors).flat()
              : [];
          const message = errorText(caught);
          setTdsPreviewState({
            key: requestKey,
            status: "error",
            error:
              validationMessages.length > 0
                ? `${message} ${validationMessages.join(" ")}`
                : message,
          });
        });
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [companyId, tdsPreviewInput, tdsPreviewKey]);
  const tcsPreviewInput = useMemo<SalesTcsPreviewInput | null>(() => {
    if (
      documentType !== "sales_invoice" ||
      withholdingTax?.type !== "tcs" ||
      !withholdingTax.rateId
    ) {
      return null;
    }
    return {
      document_date: documentDate,
      tcs_rate_id: withholdingTax.rateId,
      lines: lines.map((line) => manualLineInput(line, gstRates)),
    };
  }, [documentDate, documentType, gstRates, lines, withholdingTax]);
  const tcsPreviewKey = tcsPreviewInput
    ? JSON.stringify([companyId, tcsPreviewInput])
    : null;
  useEffect(() => {
    if (!tcsPreviewInput || !tcsPreviewKey) return undefined;
    const controller = new AbortController();
    const requestKey = tcsPreviewKey;
    const timeout = window.setTimeout(() => {
      setTcsPreviewState({ key: requestKey, status: "loading" });
      void getSalesDataSource()
        .then((source) =>
          source.previewTcs(companyId, tcsPreviewInput, controller.signal),
        )
        .then((data) => {
          if (!controller.signal.aborted) {
            setTcsPreviewState({ key: requestKey, status: "ready", data });
          }
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          const validationMessages =
            caught instanceof ApiError
              ? Object.values(caught.errors).flat()
              : [];
          const message = errorText(caught);
          setTcsPreviewState({
            key: requestKey,
            status: "error",
            error:
              validationMessages.length > 0
                ? `${message} ${validationMessages.join(" ")}`
                : message,
          });
        });
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [companyId, tcsPreviewInput, tcsPreviewKey]);
  const [savedDocument, setSavedDocument] = useState<SalesDocument | null>(
    null,
  );
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [issueConfirmationOpen, setIssueConfirmationOpen] = useState(false);
  const [deleteDraftConfirmationOpen, setDeleteDraftConfirmationOpen] =
    useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [createAction, setCreateAction] = useState<{
    signature: string;
    key: string;
  } | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  useEffect(() => {
    if (defaultsCompanyRef.current !== companyId) {
      defaultsCompanyRef.current = companyId;
      if (!id) {
        notesEditedRef.current = false;
        termsEditedRef.current = false;
      }
    }
    if (id || !isSalesDocumentCreationType(documentType)) return;
    const controller = new AbortController();
    void apiRequest<unknown>("/api/v1/company/seller-settings", {
      scope: "company",
      companyId,
      signal: controller.signal,
    })
      .then((response) => {
        if (controller.signal.aborted) return;
        const record = responseRecord(response);
        const settings =
          objectRecord(record.seller_settings) ??
          objectRecord(record.settings) ??
          record;
        if (!notesEditedRef.current) {
          setNotes(
            typeof settings.default_notes === "string"
              ? settings.default_notes
              : "",
          );
        }
        if (!termsEditedRef.current) {
          setTerms(
            typeof settings.default_terms === "string"
              ? settings.default_terms
              : "",
          );
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
      });
    return () => controller.abort();
  }, [companyId, documentType, id, setNotes, setTerms]);

  const selectedProducts = useMemo(() => {
    const selectedIds = new Set(
      lines.map((line) => line.product_id).filter(Boolean),
    );
    return products.filter((product) => selectedIds.has(product.id));
  }, [lines, products]);
  const variants = Object.entries(variantsByProduct).flatMap(
    ([productId, productVariants]) => {
      const product = products.find((candidate) => candidate.id === productId);
      if (!product) return [];
      return productVariants.map((variant) => ({
        ...variant,
        product_id: product.id,
        product_name: product.name,
        product_type: product.type,
        type: product.type,
        tracking_mode: variant.tracking_mode ?? product.tracking_mode ?? "none",
      }));
    },
  );

  useEffect(() => {
    const controller = new AbortController();
    void getSalesDataSource()
      .then((source) =>
        source.listOpenFinancialYears(companyId, controller.signal),
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setYears(result);
        setYearsLoadFailed(false);
        if (!id) {
          const selectedYear =
            result.find((year) => year.is_current) ?? result[0];
          setFinancialYearId(selectedYear?.id ?? "");
        }
        setYearsLoading(false);
      })
      .catch((caught) => {
        if (!controller.signal.aborted) {
          setYears([]);
          setYearsLoadFailed(true);
          if (!id) setFinancialYearId("");
          setYearsLoading(false);
          setError(errorText(caught));
        }
      });
    return () => controller.abort();
  }, [companyId, id]);

  useEffect(() => {
    if (!id || documentType !== "sales_return") return;
    const controller = new AbortController();
    void getSalesDataSource()
      .then((source) => source.listWarehouses(companyId, controller.signal))
      .then((result) => {
        if (!controller.signal.aborted) setWarehouses(result);
      })
      .catch((caught) => {
        if (!controller.signal.aborted) {
          setWarehouses([]);
          setError(errorText(caught));
        }
      });
    return () => controller.abort();
  }, [companyId, documentType, id]);

  useEffect(() => {
    const controller = new AbortController();
    void getPartyDataSource()
      .then((source) =>
        source.list(
          companyId,
          { per_page: 100, page: 1, is_active: true },
          controller.signal,
        ),
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setPartyCatalog({
          companyId,
          status: "ready",
          parties: result.data.filter(
            (party) => party.type === "customer" || party.type === "both",
          ),
        });
      })
      .catch((caught) => {
        if (!controller.signal.aborted) {
          setPartyCatalog({ companyId, status: "error", parties: [] });
          setError(errorText(caught));
        }
      });
    return () => controller.abort();
  }, [companyId]);

  useEffect(() => {
    if (!canViewOutstanding) return;

    const controller = new AbortController();
    const requestId = outstandingReload;
    const loadOutstanding = async () => {
      const source = await getPaymentDataSource();
      const invoices: OutstandingRow[] = [];
      const visitedCursors = new Set<string>();
      let cursor: string | undefined;

      while (true) {
        const page = await source.outstanding(
          companyId,
          {
            direction: "receivable",
            as_of_date: outstandingAsOfDate,
            per_page: "100",
            ...(cursor ? { cursor } : {}),
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        invoices.push(...page.data);
        const nextCursor = page.next_cursor ?? undefined;
        if (!nextCursor) break;
        if (visitedCursors.has(nextCursor))
          throw new Error(
            "The server returned a repeated outstanding-invoice cursor.",
          );
        visitedCursors.add(nextCursor);
        cursor = nextCursor;
      }

      const balances: Record<string, string> = {};
      const openInvoices: OutstandingRow[] = [];
      for (const invoice of invoices) {
        const balance = outstandingInvoiceBalance(invoice);
        if (compareMoney(balance, "0.00") <= 0) continue;
        const invoicePartyId = invoice.party_id ?? invoice.party?.id;
        if (!invoicePartyId)
          throw new Error(
            "The server returned an outstanding invoice without a customer.",
          );
        const key = String(invoicePartyId);
        balances[key] = addMoney(balances[key] ?? "0.00", balance);
        openInvoices.push(invoice);
      }

      if (!controller.signal.aborted) {
        setPartyOutstanding({
          companyId,
          asOfDate: outstandingAsOfDate,
          requestId,
          status: "ready",
          balances,
          invoices: openInvoices,
        });
      }
    };

    void loadOutstanding().catch((caught: unknown) => {
      if (controller.signal.aborted) return;
      setPartyOutstanding({
        companyId,
        asOfDate: outstandingAsOfDate,
        requestId,
        status: "error",
        balances: {},
        invoices: [],
        error: errorText(caught),
      });
    });
    return () => controller.abort();
  }, [canViewOutstanding, companyId, outstandingAsOfDate, outstandingReload]);

  useEffect(() => {
    const controller = new AbortController();
    void getReferenceDataSource()
      .then(async (source) => {
        const rates: TaxRate[] = [];
        let page = 1;
        while (true) {
          const result = await source.listTaxRates(
            companyId,
            { page, per_page: 100 },
            controller.signal,
          );
          rates.push(...result.data.filter((rate) => rate.is_active));
          if (page >= result.last_page) break;
          page += 1;
        }
        return rates;
      })
      .then((rates) => {
        if (!controller.signal.aborted) setTaxRateCatalog({ companyId, rates });
      })
      .catch((caught) => {
        if (!controller.signal.aborted)
          setTaxRateCatalog({
            companyId,
            rates: [],
            error: errorText(caught),
          });
      });
    return () => controller.abort();
  }, [companyId]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void getSalesDataSource()
      .then((source) => source.get(companyId, id, controller.signal))
      .then((row) => {
        if (controller.signal.aborted) return;
        setSavedDocument(row);
        if (!canEditSalesDocument(row)) {
          setReadOnly(true);
          return;
        }
        setDocumentType(row.document_type);
        setDocumentDate(row.document_date);
        setDueDate(row.due_date ?? "");
        setPartyId(row.party_id);
        setPlaceOfSupply(row.place_of_supply ?? "");
        setSupplyCategory(row.supply_category ?? "domestic");
        setWarehouseId(row.warehouse_id ?? "");
        setReference(row.reference ?? "");
        setNotes(row.notes ?? "");
        setTerms(row.terms ?? "");
        setFinancialYearId(row.financial_year_id ?? "");
        setWithholdingTax(
          row.document_type === "sales_invoice" && row.tcs_rate_id
            ? { type: "tcs", rateId: row.tcs_rate_id }
            : null,
        );
        const labelCopyType = copyTypeForLabel(row.copy_label);
        setCopyType(
          row.document_type === "sales_invoice"
            ? (labelCopyType ?? row.copy_type ?? "original")
            : (row.copy_type ?? labelCopyType ?? "original"),
        );
        setLines(
          (row.lines ?? []).map((line) => {
            const manualSalesOrderLine =
              row.document_type === "sales_order" && !line.variant_id;
            const itemName = line.item_name ?? line.variant?.name;
            const descriptionOnlyName =
              manualSalesOrderLine && !itemName && line.description;
            return {
              product_id: line.product_id ?? line.variant?.product_id ?? "",
              variant_id: line.variant_id ?? "",
              manual_item: manualSalesOrderLine,
              item_name: itemName ?? line.description ?? "",
              hsn_sac_code: line.hsn_sac_code ?? "",
              tax_rate: line.tax_rate ?? "",
              tracking_mode:
                line.tracking_mode ?? line.variant?.tracking_mode ?? "none",
              description: descriptionOnlyName ? "" : (line.description ?? ""),
              quantity: line.quantity ?? "1.000",
              unit_price: line.unit_price ?? "0.00",
              tax_inclusive: line.tax_inclusive ?? false,
              discount_percent: line.discount_percent ?? "0.00",
              tax_rate_id: line.tax_rate_id ?? "",
              cess_rate_id: line.cess_rate_id ?? "",
              batch_number: line.batch_number ?? "",
              expiry_date: line.expiry_date ?? "",
              serial_numbers: (line.serial_numbers ?? []).join(", "),
            };
          }),
        );
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
      });
    return () => controller.abort();
  }, [companyId, id, setNotes, setTerms]);

  useEffect(() => {
    if (documentType !== "sales_return") return undefined;
    const controller = new AbortController();
    void getProductDataSource()
      .then(async (source) => {
        const allProducts: ProductListItem[] = [];
        let page = 1;
        while (true) {
          const result = await source.list(
            companyId,
            { is_active: true, per_page: 100, page },
            controller.signal,
          );
          allProducts.push(...result.data);
          if (page >= result.last_page) break;
          page += 1;
          if (controller.signal.aborted) break;
        }
        return allProducts;
      })
      .then((result) => {
        if (!controller.signal.aborted)
          setProductCatalog({ companyId, products: result });
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
      });
    return () => controller.abort();
  }, [companyId, documentType]);

  useEffect(() => {
    if (documentType !== "sales_return") return undefined;
    const uncachedProducts = selectedProducts.filter(
      (product) => !Object.hasOwn(variantsByProduct, product.id),
    );
    if (uncachedProducts.length === 0) return undefined;
    const controller = new AbortController();
    void getSalesDataSource()
      .then(async (source) => {
        const loadedVariants: Record<string, SalesVariant[]> = {};
        await Promise.all(
          uncachedProducts.map(async (product) => {
            const productVariants = await source.listVariants(
              companyId,
              product.id,
              controller.signal,
            );
            loadedVariants[product.id] = productVariants;
          }),
        );
        if (!controller.signal.aborted) {
          setVariantCache((current) => ({
            companyId,
            products: {
              ...(current.companyId === companyId ? current.products : {}),
              ...loadedVariants,
            },
          }));
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
      });
    return () => controller.abort();
  }, [companyId, documentType, selectedProducts, variantsByProduct]);

  if (!can("sales.manage", permissions))
    return (
      <section className="sales-page sx">
        <h1>{id ? "Edit Invoice" : "Create Invoice"}</h1>
        <div className="sx-alert is-warning" role="alert">
          You do not have access to create or edit sales documents.
        </div>
      </section>
    );

  const updateLine = (index: number, patch: Partial<LineDraft>) => {
    setLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    );
    setFieldErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(next)) {
        if (field.startsWith(`lines.${index}.`) || field === `lines.${index}`) {
          delete next[field];
        }
      }
      return next;
    });
    setError("");
    setStale(Boolean(savedDocument));
  };

  const needsWarehouse = variants.some(
    (variant) =>
      documentType === "sales_return" &&
      (variant.product_type ?? variant.type) === "product" &&
      lines.some((line) => line.variant_id === variant.id),
  );

  const usesManualLineInput = () =>
    isSalesDocumentCreationType(documentType) || documentType === "sales_order";

  const payload = (): SalesCreateInput => {
    const common = {
      financial_year_id: financialYearId,
      document_date: documentDate,
      due_date: dueDate || undefined,
      party_id: partyId,
      place_of_supply: placeOfSupply,
      supply_category: supplyCategory,
      notes: notes || undefined,
      terms: isSalesDocumentCreationType(documentType)
        ? terms || undefined
        : undefined,
    };
    const catalogLineInput = (line: LineDraft) => {
      const trackingMode =
        variants.find((variant) => variant.id === line.variant_id)
          ?.tracking_mode ?? line.tracking_mode;
      const includeTrackingDetails = documentType === "sales_return";
      return {
        variant_id: line.variant_id,
        quantity: line.quantity,
        unit_price: line.unit_price,
        tax_inclusive: line.tax_inclusive,
        description: line.description || undefined,
        discount_percent: line.discount_percent,
        tax_rate_id: line.tax_rate_id || undefined,
        ...(line.cess_rate_id ? { cess_rate_id: line.cess_rate_id } : {}),
        ...(includeTrackingDetails && trackingMode === "batch"
          ? {
              batch_number: line.batch_number.trim() || undefined,
              expiry_date: line.expiry_date || undefined,
            }
          : {}),
        ...(includeTrackingDetails && trackingMode === "serial"
          ? { serial_numbers: parseSerialNumbers(line.serial_numbers) }
          : {}),
      };
    };
    if (isSalesDocumentCreationType(documentType)) {
      const manualLines = lines.map((line) => manualLineInput(line, gstRates));
      if (documentType === "sales_invoice")
        return {
          ...common,
          document_type: documentType,
          copy_label: copyLabelForType(copyType) ?? "ORIGINAL FOR RECIPIENT",
          ...(withholdingTax?.type === "tds" && withholdingTax.rateId
            ? { tds_rate_id: withholdingTax.rateId }
            : {}),
          ...(withholdingTax?.type === "tcs" && withholdingTax.rateId
            ? { tcs_rate_id: withholdingTax.rateId }
            : {}),
          lines: manualLines,
        };
      return {
        ...common,
        document_type: documentType,
        copy_type: copyType,
        lines: manualLines,
      };
    }

    if (documentType === "sales_order") {
      return {
        ...common,
        document_type: documentType,
        copy_type: copyType,
        warehouse_id: warehouseId || undefined,
        reference: reference || undefined,
        lines: lines.map((line) => manualLineInput(line, gstRates)),
      };
    }

    return {
      ...common,
      document_type: documentType,
      copy_type: copyType,
      warehouse_id: warehouseId || undefined,
      reference: reference || undefined,
      lines: lines.map(catalogLineInput),
    };
  };
  const activeTdsPreview =
    tdsPreviewKey && tdsPreviewState?.key === tdsPreviewKey
      ? tdsPreviewState
      : null;
  const tdsPreviewData =
    activeTdsPreview?.status === "ready" ? activeTdsPreview.data : undefined;
  const tdsPreviewPending =
    Boolean(tdsPreviewInput) &&
    (activeTdsPreview === null || activeTdsPreview.status === "loading");
  const activeTcsPreview =
    tcsPreviewKey && tcsPreviewState?.key === tcsPreviewKey
      ? tcsPreviewState
      : null;
  const tcsPreviewData =
    activeTcsPreview?.status === "ready" ? activeTcsPreview.data : undefined;
  const tcsPreviewPending =
    Boolean(tcsPreviewInput) &&
    (activeTcsPreview === null || activeTcsPreview.status === "loading");
  const { rows: savedTotalRows, grandTotal: savedGrandTotal } =
    invoiceSummary(savedDocument);
  const hasUnavailableTaxRate =
    Boolean(taxRateResult?.error) ||
    lines.some((line) => {
      const gstRateId = lineTaxRateId(line);
      const hasGstRate = gstRates.some((rate) => rate.id === gstRateId);
      const hasCessRate = taxRates.some(
        (rate) => rate.id === line.cess_rate_id && rate.type === "cess",
      );
      return (
        (Boolean(line.tax_rate_id) && !hasGstRate && !line.tax_rate) ||
        (Boolean(line.cess_rate_id) && !hasCessRate)
      );
    });
  const liveAmountEstimate = hasUnavailableTaxRate
    ? null
    : estimateSalesAmounts(
        lines.map((line) => {
          const gstRateId = lineTaxRateId(line);
          const gstRate = gstRates.find((rate) => rate.id === gstRateId);
          const cessRate = taxRates.find(
            (rate) => rate.id === line.cess_rate_id && rate.type === "cess",
          );
          return {
            quantity: line.quantity,
            unit_price: line.unit_price,
            discount_percent: line.discount_percent,
            tax_rate: gstRate?.rate ?? line.tax_rate,
            cess_rate: cessRate?.rate,
            tax_inclusive: line.tax_inclusive,
          };
        }),
      );
  const showLiveEstimate = !savedDocument || stale;
  const liveEstimateRows: InvoiceSummaryRow[] = liveAmountEstimate
    ? [
        {
          label: "Subtotal before discount",
          value: liveAmountEstimate.subtotal,
        },
        { label: "Discount", value: liveAmountEstimate.discount_total },
        {
          label: "Taxable value estimate",
          value: liveAmountEstimate.taxable_value,
        },
        { label: "Tax estimate", value: liveAmountEstimate.tax_total },
      ]
    : [];
  const summaryRows = showLiveEstimate ? liveEstimateRows : savedTotalRows;
  const summaryGrandTotal =
    tdsPreviewInput || tcsPreviewInput
      ? (tdsPreviewData?.grand_total ?? tcsPreviewData?.grand_total)
      : showLiveEstimate
        ? liveAmountEstimate?.grand_total
        : savedGrandTotal;

  const saveDraft = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setFieldErrors({});
    if (!partyId) {
      const message = "Select a customer from the party list.";
      setFieldErrors({ party_id: message });
      setError(message);
      setBusy(false);
      return;
    }
    if (documentType === "sales_invoice" && !dueDate) {
      const message = "Add a due date to save this invoice.";
      setFieldErrors({ due_date: "Enter a due date." });
      setError(message);
      setBusy(false);
      return;
    }
    if (lines.length > 100) {
      setFieldErrors({ lines: "A document can contain at most 100 lines." });
      setBusy(false);
      return;
    }
    const missingDetailsIndex = lines.findIndex(
      (line) => usesManualLineInput() && !line.item_name.trim(),
    );
    if (missingDetailsIndex >= 0) {
      setFieldErrors({
        [`lines.${missingDetailsIndex}.item_name`]: "Enter an item name.",
      });
      setError(`Enter an item name for line ${missingDetailsIndex + 1}.`);
      setBusy(false);
      return;
    }
    const missingVariantIndex = lines.findIndex(
      (line) => !usesManualLineInput() && !line.variant_id,
    );
    if (missingVariantIndex >= 0) {
      setFieldErrors({
        [`lines.${missingVariantIndex}.variant_id`]: "Select a variant.",
      });
      setError(
        `Select a variant for line ${missingVariantIndex + 1} before saving.`,
      );
      setBusy(false);
      return;
    }
    const trackingErrors = isSalesDocumentCreationType(documentType)
      ? {}
      : validateTrackingDetails(lines, variants, documentType);
    if (Object.keys(trackingErrors).length > 0) {
      setFieldErrors(trackingErrors);
      setError(
        "Enter valid batch or serial details for tracked product lines.",
      );
      setBusy(false);
      return;
    }
    const warehouseIsEligible = warehouses.some(
      (warehouse) => warehouse.id === warehouseId,
    );
    if (needsWarehouse && !warehouseIsEligible) {
      setFieldErrors({
        warehouse_id: "Select an active warehouse for this company.",
      });
      setError(
        "Select an active warehouse for this company before saving this stock-affecting document.",
      );
      setBusy(false);
      return;
    }
    try {
      const source = await getSalesDataSource();
      if (id) {
        const updateInput: Partial<SalesCreateInput> & {
          tcs_rate_id?: string | null;
        } = payload();
        delete updateInput.document_type;
        delete updateInput.financial_year_id;
        if (
          documentType === "sales_invoice" &&
          savedDocument?.tcs_rate_id &&
          withholdingTax?.type !== "tcs"
        ) {
          updateInput.tcs_rate_id = null;
        }
        const result = await source.update(companyId, id, updateInput);
        setSavedDocument(result);
        setStale(false);
      } else {
        const requestBody = payload();
        const signature = JSON.stringify(requestBody);
        const key =
          createAction?.signature === signature
            ? createAction.key
            : newIdempotencyKey();
        setCreateAction({ signature, key });
        const result = await source.create(companyId, requestBody, key);
        setSavedDocument(result);
        setStale(false);
        setCreateAction(null);
        setWithholdingTax(null);
        navigate(`/invoices/${result.id}/edit`, { replace: true });
      }
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(
          caught.status === 409
            ? "Start a new save. The idempotency key was reused with different data."
            : errorText(caught),
        );
        setFieldErrors(
          Object.fromEntries(
            Object.entries(caught.errors).map(([field, messages]) => [
              field,
              messages[0] ?? "The value is invalid.",
            ]),
          ),
        );
        if (
          caught.status === 409 ||
          (caught.kind !== "network" && caught.kind !== "timeout")
        ) {
          setCreateAction(null);
        }
      } else {
        setError(errorText(caught));
        setCreateAction(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void saveDraft();
  };

  const preview = async () => {
    if (!savedDocument || busy || previewBusy || stale) return;
    setPreviewBusy(true);
    setPreviewError("");
    let previewWindow: Window | null = null;
    let previewUrl: string | null = null;
    try {
      if (savedDocument.document_type === "sales_invoice") {
        previewWindow = window.open("about:blank", "_blank");
        if (!previewWindow)
          throw new Error("The PDF preview window was blocked.");
        previewWindow.opener = null;

        const source = await getSalesDataSource();
        const pdf = await source.downloadPdf(companyId, savedDocument.id);
        previewUrl = URL.createObjectURL(pdf);
        previewWindow.location.replace(previewUrl);
      } else {
        const selectedCopyLabel =
          copyLabelForType(copyType) ?? "ORIGINAL FOR RECIPIENT";
        const { pdfInput, seller } = await loadSalesPdfContext(
          {
            ...savedDocument,
            copy_type: copyType,
            copy_label: selectedCopyLabel,
          },
          companyId,
        );
        await printFrontendDocument(pdfInput, seller, companyId);
      }
    } catch (caught) {
      previewWindow?.close();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewError(`Could not generate invoice PDF: ${errorText(caught)}`);
    } finally {
      setPreviewBusy(false);
    }
  };

  const issue = () => {
    if (!id || busy) return;
    setIssueConfirmationOpen(true);
  };

  const confirmIssue = async () => {
    if (!id || busy) return;
    setBusy(true);
    try {
      const source = await getSalesDataSource();
      const fallbackWarehouseId =
        warehouseId ||
        savedDocument?.warehouse_id ||
        savedDocument?.warehouse?.id;
      const attempt = await issueAndReconcile(
        () =>
          fallbackWarehouseId
            ? source.issue(companyId, id, fallbackWarehouseId)
            : source.issue(companyId, id),
        (signal) => source.get(companyId, id, signal),
      );
      if (attempt.status === "unconfirmed") {
        if (attempt.currentDocument) setSavedDocument(attempt.currentDocument);
        setError(issueOutcomeError(attempt));
        return;
      }
      if (attempt.status === "pending" && expectsDirectIssue(role)) {
        setError(unexpectedApprovalForDirectIssuer);
        return;
      }
      navigate(`/invoices/${id}`, {
        state:
          attempt.status === "issued"
            ? {
                issueNotice:
                  "Invoice successfully generated! Your billing process is complete.",
              }
            : null,
      });
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
      setIssueConfirmationOpen(false);
    }
  };

  const deleteDraft = () => {
    if (!id || busy) return;
    setDeleteDraftConfirmationOpen(true);
  };

  const confirmDeleteDraft = async () => {
    if (!id || busy) return;
    setBusy(true);
    try {
      await (await getSalesDataSource()).deleteDraft(companyId, id);
      navigate(listPath);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
      setDeleteDraftConfirmationOpen(false);
    }
  };

  if (readOnly) {
    return (
      <section className="sales-page sx">
        <div className="sx-empty sx-card">
          <span className="sx-empty-icon">
            <Icon name="info" />
          </span>
          <h1>Edit Invoice</h1>
          <div className="sx-alert is-info" role="status">
            {savedDocument?.document_type === "delivery_challan"
              ? "This historical delivery challan is read-only."
              : savedDocument?.document_type === "sales_return"
                ? "Sales returns are read-only. Historical return records remain available."
                : savedDocument?.status === "issued" &&
                    savedDocument.document_type === "sales_invoice"
                  ? "Issued invoices cannot be edited. Use a return to correct them."
                  : savedDocument?.status === "cancelled"
                    ? "Cancelled documents are read-only."
                    : "This document cannot be edited."}
          </div>
          <button
            type="button"
            className="sx-btn sx-btn-primary"
            onClick={() => navigate(`/invoices/${id}`)}
          >
            View document
          </button>
        </div>
      </section>
    );
  }

  const manualLineMode = usesManualLineInput();
  const selectedParty = parties.find((party) => party.id === partyId);
  const currentPartyOutstanding =
    canViewOutstanding &&
    partyOutstanding.companyId === companyId &&
    partyOutstanding.asOfDate === outstandingAsOfDate &&
    partyOutstanding.requestId === outstandingReload
      ? partyOutstanding
      : null;
  const partyOutstandingStatus =
    currentPartyOutstanding?.status ??
    (canViewOutstanding ? "loading" : "forbidden");
  const partySearchTerm = partyQuery.trim().toLocaleLowerCase();
  const partyOptions = parties.filter((party) =>
    party.display_name.toLocaleLowerCase().includes(partySearchTerm),
  );
  const selectedPartyInvoices =
    selectedParty && currentPartyOutstanding?.status === "ready"
      ? currentPartyOutstanding.invoices.filter(
          (invoice) =>
            String(invoice.party_id ?? invoice.party?.id) === selectedParty.id,
        )
      : [];
  const selectedPartyOutstanding =
    selectedParty && currentPartyOutstanding?.status === "ready"
      ? (currentPartyOutstanding.balances[selectedParty.id] ?? "0.00")
      : undefined;
  const selectedYear = years.find((year) => year.id === financialYearId);
  const selectParty = (party: Party) => {
    setPartyId(party.id);
    setPartyQuery(party.display_name);
    setPartyPickerOpen(false);
    setActivePartyIndex(-1);
    if (party.state_code) setPlaceOfSupply(party.state_code);
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.party_id;
      return next;
    });
    setError("");
    setStale(Boolean(savedDocument));
  };
  const handleCustomerCreated = (party: Party) => {
    setPartyCatalog((current) => ({
      companyId,
      status: "ready",
      parties: [
        party,
        ...(current.companyId === companyId
          ? current.parties.filter((existing) => existing.id !== party.id)
          : []),
      ],
    }));
    selectParty(party);
    setCustomerDrawerOpen(false);
  };
  const errorKeys = Object.keys(fieldErrors);
  const countErrors = (test: (key: string) => boolean) =>
    errorKeys.filter(test).length;
  const detailsErrorCount = countErrors((key) =>
    [
      "document_type",
      "financial_year_id",
      "copy_type",
      "copy_label",
      "document_date",
      "due_date",
      "reference",
    ].includes(key),
  );
  const customerErrorCount = countErrors((key) =>
    ["party_id", "place_of_supply", "supply_category", "warehouse_id"].includes(
      key,
    ),
  );
  const lineErrorCount = countErrors(
    (key) =>
      key === "tds_rate_id" ||
      key === "tcs_rate_id" ||
      key === "lines" ||
      key.startsWith("lines."),
  );
  const additionalErrorCount = countErrors(
    (key) => key === "notes" || key === "terms",
  );
  const scrollToSection = (sectionId: string) => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.document.getElementById(sectionId)?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };
  const sectionNav: Array<{
    id: string;
    label: string;
    errors: number;
    meta?: string;
  }> = [
    {
      id: "ib-section-customer",
      label: "Customer Information",
      errors: customerErrorCount,
    },
    {
      id: "ib-section-details",
      label: "Details",
      errors: detailsErrorCount,
    },
    {
      id: "ib-section-items",
      label: "Products & Services",
      errors: lineErrorCount,
      meta: String(lines.length),
    },
    {
      id: "ib-section-additional",
      label: "Additional Info",
      errors: additionalErrorCount,
    },
  ];
  const saveStatus = stale
    ? { tone: "dirty", text: "Unsaved changes — save to refresh totals" }
    : savedDocument
      ? { tone: "saved", text: "Draft saved" }
      : { tone: "new", text: "Not saved yet" };
  const addLine = () =>
    setLines((current) => [
      ...current,
      {
        ...emptyLine,
        manual_item:
          documentType === "sales_order" &&
          (current[current.length - 1]?.manual_item ?? false),
      },
    ]);

  return (
    <section className="sales-page sx sx-builder invoice-builder-page">
      <nav className="sx-breadcrumb" aria-label="Breadcrumb">
        <Link to={listPath}>
          <Icon name="back" />
          Invoices
        </Link>
      </nav>
      <header className="sx-header ib-header">
        <div className="sx-title-block">
          <div className="sx-title-row">
            <h1 tabIndex={-1}>
              {id ? "Edit" : "Create"}{" "}
              {documentType === "sales_invoice"
                ? "Tax Invoice"
                : documentTypeLabel(documentType).toLowerCase()}
            </h1>
            {savedDocument ? (
              <StatusChip status={savedDocument.status} />
            ) : (
              <span className="sx-status is-draft">
                <span className="sx-status-dot" aria-hidden="true" />
                Not saved
              </span>
            )}
          </div>
          {!id && documentType === "sales_invoice" ? (
            <p className="sx-subtitle">
              Generate professional invoices in just a few clicks.
            </p>
          ) : null}
        </div>
      </header>
      <nav className="ib-section-nav" aria-label="Form sections">
        {sectionNav.map((item, navIndex) => (
          <button
            key={item.id}
            type="button"
            className="ib-nav-item"
            onClick={() => scrollToSection(item.id)}
          >
            <span className="ib-nav-index" aria-hidden="true">
              {navIndex + 1}
            </span>
            {item.label}
            {item.meta ? (
              <span className="ib-nav-meta">{item.meta}</span>
            ) : null}
            {item.errors > 0 ? (
              <span className="ib-nav-error">
                {item.errors}
                <span className="sx-sr-only"> fields need attention</span>
              </span>
            ) : null}
          </button>
        ))}
      </nav>
      <MockModeBanner />
      {error ? (
        <div className="sx-alert is-danger" role="alert" tabIndex={-1}>
          <strong>Could not save invoice</strong>
          <p>{error}</p>
        </div>
      ) : null}
      {previewError ? (
        <div className="sx-alert is-danger" role="alert">
          <strong>Could not generate preview</strong>
          <p>{previewError}</p>
        </div>
      ) : null}
      {!yearsLoading && !yearsLoadFailed && years.length === 0 ? (
        <div className="sx-alert is-warning" role="alert">
          No OPEN financial year is available. Create or open a financial year
          before saving.{" "}
          {can("financial_year.manage", permissions) ? (
            <Link to="/admin/financial-years">Manage financial Years</Link>
          ) : (
            "Ask a company administrator to create or open one."
          )}
        </div>
      ) : null}
      <form className="invoice-builder-form" onSubmit={handleSubmit}>
        <div className="sx-builder-layout invoice-builder-columns">
          <div className="sx-builder-main invoice-builder-main">
            <section
              id="ib-section-customer"
              className="sx-card invoice-card ib-section ib-customer"
              aria-labelledby="ib-customer-title"
            >
              <div className="ib-section-head">
                <span className="ib-step" aria-hidden="true">
                  1
                </span>
                <div>
                  <h2 id="ib-customer-title">Customer Information</h2>
                  <p>Customer Name (as it will appear on the invoice).</p>
                </div>
                {customerErrorCount > 0 ? (
                  <span className="ib-badge-error">
                    {customerErrorCount} to fix
                  </span>
                ) : null}
              </div>
              <div className="ib-grid ib-grid-3">
                <div className="sx-field ib-field ib-span-2 ib-party-field">
                  <div className="ib-party-field-heading">
                    <label htmlFor="ib-party-search">Select Customer</label>
                    {can("party.manage", permissions) ? (
                      <button
                        type="button"
                        className="ib-create-customer"
                        aria-label="Create customer"
                        onClick={() => {
                          setPartyPickerOpen(false);
                          setCustomerDrawerOpen(true);
                        }}
                      >
                        Create Customer
                      </button>
                    ) : null}
                  </div>
                  <div
                    className="ib-party-picker"
                    ref={partyPickerRef}
                    onBlur={(event) => {
                      const nextTarget = event.relatedTarget;
                      if (
                        nextTarget instanceof Node &&
                        event.currentTarget.contains(nextTarget)
                      )
                        return;
                      setPartyPickerOpen(false);
                      setActivePartyIndex(-1);
                    }}
                  >
                    <div className="ib-party-picker-control">
                      <input
                        id="ib-party-search"
                        aria-label="Party"
                        ref={partySearchRef}
                        type="search"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-haspopup="listbox"
                        aria-expanded={partyPickerOpen}
                        aria-controls={
                          partyPickerOpen ? "ib-party-options" : undefined
                        }
                        aria-activedescendant={
                          partyPickerOpen && partyOptions[activePartyIndex]
                            ? `ib-party-option-${activePartyIndex}`
                            : undefined
                        }
                        aria-invalid={Boolean(fieldErrors.party_id)}
                        aria-busy={
                          partiesLoading || partyOutstandingStatus === "loading"
                        }
                        autoComplete="off"
                        placeholder="Search customers by name, company, GSTIN, tags..."
                        required
                        value={
                          partyPickerOpen
                            ? partyQuery
                            : (selectedParty?.display_name ?? "")
                        }
                        onFocus={() => {
                          if (!partyPickerOpen) {
                            setPartyQuery("");
                            setPartyPickerOpen(true);
                          }
                        }}
                        onChange={(event) => {
                          const matchingParty = parties.find(
                            (party) => party.id === event.target.value,
                          );
                          if (matchingParty) {
                            selectParty(matchingParty);
                            return;
                          }
                          setPartyId("");
                          setPartyQuery(event.target.value);
                          setPartyPickerOpen(true);
                          setActivePartyIndex(-1);
                          setStale(Boolean(savedDocument));
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "ArrowDown") {
                            event.preventDefault();
                            if (!partyPickerOpen) {
                              setPartyPickerOpen(true);
                            } else if (partyOptions.length > 0) {
                              setActivePartyIndex((current) =>
                                Math.min(current + 1, partyOptions.length - 1),
                              );
                            }
                          } else if (event.key === "ArrowUp") {
                            event.preventDefault();
                            if (!partyPickerOpen) {
                              setPartyPickerOpen(true);
                            } else if (partyOptions.length > 0) {
                              setActivePartyIndex((current) =>
                                current <= 0
                                  ? partyOptions.length - 1
                                  : current - 1,
                              );
                            }
                          } else if (event.key === "Enter" && partyPickerOpen) {
                            event.preventDefault();
                            const active = partyOptions[activePartyIndex];
                            if (active) selectParty(active);
                          } else if (
                            event.key === "Escape" &&
                            partyPickerOpen
                          ) {
                            event.preventDefault();
                            setPartyPickerOpen(false);
                            setActivePartyIndex(-1);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="ib-party-picker-toggle"
                        aria-label={
                          partyPickerOpen
                            ? "Hide party options"
                            : "Show party options"
                        }
                        aria-expanded={partyPickerOpen}
                        onClick={() => {
                          if (partyPickerOpen) {
                            setPartyPickerOpen(false);
                            setActivePartyIndex(-1);
                          } else {
                            partySearchRef.current?.focus();
                          }
                        }}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 16 16"
                          focusable="false"
                        >
                          <path d="m3.5 6 4.5 4 4.5-4" />
                        </svg>
                      </button>
                    </div>
                    {partyPickerOpen ? (
                      <div className="ib-party-picker-menu">
                        <ul
                          id="ib-party-options"
                          role="listbox"
                          aria-label="Customers"
                        >
                          {partyOptions.map((party, index) => {
                            const balance =
                              currentPartyOutstanding?.status === "ready"
                                ? (currentPartyOutstanding.balances[party.id] ??
                                  "0.00")
                                : null;
                            return (
                              <li
                                id={`ib-party-option-${index}`}
                                key={party.id}
                                role="option"
                                aria-selected={party.id === partyId}
                                className={
                                  index === activePartyIndex
                                    ? "is-active"
                                    : undefined
                                }
                                onMouseDown={(event) => event.preventDefault()}
                                onMouseEnter={() => setActivePartyIndex(index)}
                                onClick={() => selectParty(party)}
                              >
                                <span className="ib-party-option-main">
                                  <strong>{party.display_name}</strong>
                                  <small>
                                    {party.state_code
                                      ? `State ${party.state_code}`
                                      : "Customer"}
                                  </small>
                                </span>
                                <span className="ib-party-option-balance">
                                  <small>Outstanding</small>
                                  <strong>
                                    {balance !== null
                                      ? formatIndianRupees(balance)
                                      : partyOutstandingStatus === "error"
                                        ? "Unavailable"
                                        : partyOutstandingStatus === "forbidden"
                                          ? "Restricted"
                                          : "Loading…"}
                                  </strong>
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                        {partiesLoading ? (
                          <small
                            className="ib-party-picker-status"
                            role="status"
                          >
                            Loading customers…
                          </small>
                        ) : partyOptions.length === 0 ? (
                          <small
                            className="ib-party-picker-status"
                            role="status"
                          >
                            No matching customers.
                          </small>
                        ) : null}
                        {partyOutstandingStatus === "error" ? (
                          <div className="ib-party-picker-error" role="alert">
                            <span>
                              Could not load outstanding balances:{" "}
                              {currentPartyOutstanding?.error}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setOutstandingReload((current) => current + 1)
                              }
                            >
                              Retry
                            </button>
                          </div>
                        ) : partyOutstandingStatus === "forbidden" ? (
                          <small
                            className="ib-party-picker-status"
                            role="status"
                          >
                            Payment viewing permission is required to see
                            balances.
                          </small>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <small className="sx-field-hint">
                    Search and select a customer to view their outstanding
                    balance instantly.
                  </small>
                  {fieldErrors.party_id ? (
                    <small className="sx-field-error">
                      {fieldErrors.party_id}
                    </small>
                  ) : null}
                </div>
                <label className="sx-field ib-field">
                  <span>Place of Supply</span>
                  <input
                    aria-label="Place of Supply"
                    value={placeOfSupply}
                    onChange={(event) => {
                      setPlaceOfSupply(event.target.value);
                      setStale(Boolean(savedDocument));
                    }}
                    placeholder="State"
                    required
                  />
                </label>
                <fieldset
                  className="ib-supply-field ib-span-2"
                  aria-describedby={
                    fieldErrors.supply_category
                      ? "ib-supply-category-error"
                      : undefined
                  }
                >
                  <legend>Supply Category</legend>
                  <div className="ib-supply-options">
                    {(
                      [
                        ["domestic", "Domestic"],
                        ["export", "Export"],
                        ["sez", "SEZ"],
                      ] as const
                    ).map(([value, label]) => (
                      <label
                        key={value}
                        className={`ib-supply-option${supplyCategory === value ? " is-selected" : ""}`}
                      >
                        <input
                          type="radio"
                          name="supply_category"
                          value={value}
                          checked={supplyCategory === value}
                          onChange={() => {
                            setSupplyCategory(value);
                            setStale(Boolean(savedDocument));
                          }}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                  {fieldErrors.supply_category ? (
                    <small
                      id="ib-supply-category-error"
                      className="sx-field-error"
                    >
                      {fieldErrors.supply_category}
                    </small>
                  ) : null}
                </fieldset>
                {needsWarehouse ? (
                  <label className="sx-field ib-field">
                    <span>Warehouse</span>
                    <select
                      value={warehouseId}
                      onChange={(event) => {
                        setWarehouseId(event.target.value);
                        setFieldErrors((current) => {
                          const next = { ...current };
                          delete next.warehouse_id;
                          return next;
                        });
                        setError("");
                        setStale(Boolean(savedDocument));
                      }}
                      required
                    >
                      <option value="">Select warehouse</option>
                      {warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>
                          {warehouse.name}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.warehouse_id ? (
                      <small className="sx-field-error">
                        {fieldErrors.warehouse_id}
                      </small>
                    ) : null}
                  </label>
                ) : null}
              </div>
              {selectedParty ? (
                <div className="ib-party-card" aria-live="polite">
                  <span className="ib-party-avatar" aria-hidden="true">
                    {initials(selectedParty.display_name)}
                  </span>
                  <div className="ib-party-details">
                    <strong>{selectedParty.display_name}</strong>
                    <span>
                      {selectedParty.state_code
                        ? `State code ${selectedParty.state_code}`
                        : "No state code on file"}
                    </span>
                  </div>
                  <div className="ib-party-balance">
                    <span>Outstanding Balance</span>
                    <strong>
                      {partyOutstandingStatus === "ready" &&
                      selectedPartyOutstanding !== undefined
                        ? formatIndianRupees(selectedPartyOutstanding)
                        : partyOutstandingStatus === "loading"
                          ? "Loading…"
                          : partyOutstandingStatus === "forbidden"
                            ? "Restricted"
                            : "Unavailable"}
                    </strong>
                  </div>
                  {selectedParty.state_code &&
                  placeOfSupply === selectedParty.state_code ? (
                    <span className="ib-party-note">
                      Place of Supply filled from Customer
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="ib-hint">
                  Choose a customer to fill in the place of Supply.
                </p>
              )}
              {selectedParty && partyOutstandingStatus === "error" ? (
                <div className="ib-party-load-error" role="alert">
                  <span>
                    Could not load outstanding invoices:{" "}
                    {currentPartyOutstanding?.error}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setOutstandingReload((current) => current + 1)
                    }
                  >
                    Retry
                  </button>
                </div>
              ) : null}
              {selectedParty && partyOutstandingStatus === "forbidden" ? (
                <p className="ib-hint">
                  Payment viewing permission is required to see this party’s
                  balances.
                </p>
              ) : null}
              {selectedPartyInvoices.length > 0 ? (
                <details className="ib-pending-invoices">
                  <summary>
                    Review {selectedPartyInvoices.length} pending{" "}
                    {selectedPartyInvoices.length === 1
                      ? "invoice"
                      : "invoices"}
                  </summary>
                  <p>
                    These invoices remain separate and are not added to this
                    invoice. Their links are for reference only and are not
                    saved on the new document.
                  </p>
                  <ul>
                    {selectedPartyInvoices.map((invoice, index) => {
                      const invoiceId = String(
                        invoice.document_id ??
                          invoice.invoice_id ??
                          invoice.id ??
                          "",
                      );
                      const invoiceNumber =
                        invoice.document_number ??
                        invoice.number ??
                        (invoiceId
                          ? `Invoice ${invoiceId}`
                          : "Pending invoice");
                      const dueDateLabel =
                        invoice.due_date ?? invoice.document_date;
                      const invoiceBalance = outstandingInvoiceBalance(invoice);
                      return (
                        <li key={invoiceId || `${invoiceNumber}-${index}`}>
                          {invoiceId ? (
                            <Link to={`/invoices/${invoiceId}`}>
                              {invoiceNumber}
                            </Link>
                          ) : (
                            <span>{invoiceNumber}</span>
                          )}
                          {dueDateLabel ? (
                            <small>Due {dueDateLabel.slice(0, 10)}</small>
                          ) : null}
                          <strong>{formatIndianRupees(invoiceBalance)}</strong>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              ) : null}
            </section>

            <section
              id="ib-section-details"
              className="sx-card invoice-card ib-section"
              aria-labelledby="ib-details-title"
            >
              <div className="ib-section-head">
                <span className="ib-step" aria-hidden="true">
                  2
                </span>
                <div>
                  <h2 id="ib-details-title">Invoice Details</h2>
                  <p>
                    Enter all essential invoice information, including document
                    type, financial year, dates, and reference details.
                  </p>
                </div>
                {detailsErrorCount > 0 ? (
                  <span className="ib-badge-error">
                    {detailsErrorCount} to fix
                  </span>
                ) : null}
              </div>
              <div className="ib-grid ib-grid-3">
                <label className="sx-field ib-field">
                  <span>Invoice Type</span>
                  <select
                    value={documentType}
                    disabled={Boolean(id)}
                    aria-label="Document type"
                    aria-describedby="sales-document-type-help"
                    onChange={(event) => {
                      if (isSalesDocumentCreationType(event.target.value))
                        setDocumentType(event.target.value);
                    }}
                  >
                    {documentTypeOptions.map((type) => (
                      <option key={type} value={type}>
                        {documentTypeLabel(type)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="sx-field ib-field">
                  <span>Financial Year</span>
                  <select
                    aria-label="Financial Year"
                    value={financialYearId}
                    disabled={Boolean(id)}
                    onChange={(event) => {
                      setFinancialYearId(event.target.value);
                      setStale(Boolean(savedDocument));
                    }}
                    required={!id}
                  >
                    {years.length === 0 ? (
                      <option value="" disabled>
                        {yearsLoading
                          ? "Loading financial years…"
                          : yearsLoadFailed
                            ? "Could not load financial years"
                            : "No open financial year"}
                      </option>
                    ) : null}
                    {financialYearId &&
                    !years.some((year) => year.id === financialYearId) ? (
                      <option value={financialYearId}>{financialYearId}</option>
                    ) : null}
                    {years.map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.name ?? year.id}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.financial_year_id ? (
                    <small className="sx-field-error">
                      {fieldErrors.financial_year_id}
                    </small>
                  ) : null}
                </label>
                <label className="sx-field ib-field">
                  <span>Invoice Copy &amp; Duplicate</span>
                  <select
                    aria-label="Copy"
                    value={copyType}
                    onChange={(event) => {
                      setCopyType(
                        event.target.value as
                          "original" | "duplicate" | "triplicate",
                      );
                      setStale(Boolean(savedDocument));
                    }}
                  >
                    <option value="original">Original</option>
                    <option value="duplicate">Duplicate</option>
                    <option value="triplicate">Triplicate</option>
                  </select>
                </label>
                <label className="sx-field ib-field">
                  <span>Invoice Date</span>
                  <input
                    aria-label="Invoice Date"
                    type="date"
                    value={documentDate}
                    max={dueDate || undefined}
                    onChange={(event) => {
                      setDocumentDate(event.target.value);
                      setStale(Boolean(savedDocument));
                    }}
                    required
                  />
                </label>
                <label className="sx-field ib-field">
                  <span>Due Date</span>
                  <input
                    aria-label="Due Date"
                    type="date"
                    min={documentDate}
                    value={dueDate}
                    onChange={(event) => {
                      setDueDate(event.target.value);
                      setFieldErrors((current) => {
                        const next = { ...current };
                        delete next.due_date;
                        return next;
                      });
                      setStale(Boolean(savedDocument));
                    }}
                    required={documentType === "sales_invoice"}
                  />
                  {fieldErrors.due_date ? (
                    <small className="sx-field-error">
                      {fieldErrors.due_date}
                    </small>
                  ) : null}
                </label>
                <label className="sx-field ib-field">
                  <span>Reference Details &amp; Additional Information</span>
                  <input
                    aria-label="Reference"
                    placeholder="e.g. PO Number, Order Number etc... (Optional)"
                    value={reference}
                    onChange={(event) => {
                      setReference(event.target.value);
                      setStale(Boolean(savedDocument));
                    }}
                  />
                </label>
              </div>
              <p className="ib-hint" id="sales-document-type-help">
                Create tax invoices, quotations, and proforma invoices here.
                Orders, challans, and returns come from conversion flows;
                journal vouchers belong to accounting.
              </p>
            </section>

            <section
              id="ib-section-items"
              className="sx-card sx-lines-card invoice-card invoice-lines-card ib-section ib-items"
              aria-labelledby="ib-items-title"
            >
              <div className="ib-section-head ib-items-head">
                <span className="ib-step" aria-hidden="true">
                  3
                </span>
                <div>
                  <h2 id="ib-items-title">Products &amp; Services</h2>
                  <p>{lines.length} of 100 lines used</p>
                </div>
                {lineErrorCount > 0 ? (
                  <span className="ib-badge-error">
                    {lineErrorCount} to fix
                  </span>
                ) : null}
                <button
                  type="button"
                  className="sx-btn sx-btn-secondary"
                  disabled={lines.length >= 100}
                  onClick={addLine}
                >
                  <Icon name="plus" />
                  Add line
                </button>
              </div>
              <div className="ib-line-list">
                {lines.map((line, index) => {
                  const manualLine = manualLineMode;
                  const productVariants = variants.filter(
                    (variant) => variant.product_id === line.product_id,
                  );
                  const trackingMode =
                    productVariants.find(
                      (variant) => variant.id === line.variant_id,
                    )?.tracking_mode ?? line.tracking_mode;
                  const needsTrackingDetails = documentType === "sales_return";
                  const showTracking =
                    needsTrackingDetails &&
                    (trackingMode === "batch" || trackingMode === "serial");
                  const lineTitle = line.item_name.trim();
                  const lineHasError = errorKeys.some(
                    (key) =>
                      key === `lines.${index}` ||
                      key.startsWith(`lines.${index}.`),
                  );
                  return (
                    <article
                      className={`ib-line-card${lineHasError ? " has-error" : ""}`}
                      key={index}
                    >
                      <header className="ib-line-head">
                        <span className="ib-row-number">{index + 1}</span>
                        <span className="sx-sr-only">Line {index + 1}</span>
                        <div className="ib-line-title">
                          <strong className={lineTitle ? "" : "is-empty"}>
                            {lineTitle || "New item"}
                          </strong>
                          {line.hsn_sac_code.trim() ? (
                            <span>HSN/SAC {line.hsn_sac_code.trim()}</span>
                          ) : null}
                        </div>
                        <div className="ib-row-actions">
                          <button
                            type="button"
                            className="sx-btn sx-btn-icon"
                            aria-label="Duplicate"
                            title={`Duplicate line ${index + 1}`}
                            disabled={lines.length >= 100}
                            onClick={() =>
                              setLines((current) => [
                                ...current.slice(0, index + 1),
                                { ...line },
                                ...current.slice(index + 1),
                              ])
                            }
                          >
                            <Icon name="copy" />
                          </button>
                          <button
                            type="button"
                            className="sx-btn sx-btn-icon is-danger"
                            aria-label="Remove"
                            title={`Remove line ${index + 1}`}
                            disabled={lines.length === 1}
                            onClick={() =>
                              setLines((current) =>
                                current.filter(
                                  (_, lineIndex) => lineIndex !== index,
                                ),
                              )
                            }
                          >
                            <Icon name="trash" />
                          </button>
                        </div>
                      </header>

                      <div className="ib-line-grid">
                        {!manualLine ? (
                          <>
                            <label className="ib-f ib-s4">
                              <span>Product</span>
                              <select
                                aria-label="Product"
                                value={line.product_id}
                                onChange={(event) => {
                                  setError("");
                                  updateLine(index, {
                                    product_id: event.target.value,
                                    variant_id: "",
                                    manual_item: false,
                                    item_name:
                                      products.find(
                                        (product) =>
                                          product.id === event.target.value,
                                      )?.name ?? "",
                                    hsn_sac_code:
                                      products.find(
                                        (product) =>
                                          product.id === event.target.value,
                                      )?.hsnSacCode?.code ?? "",
                                    tracking_mode: "none",
                                    tax_rate_id:
                                      products.find(
                                        (product) =>
                                          product.id === event.target.value,
                                      )?.tax_rate_id ?? "",
                                    batch_number: "",
                                    expiry_date: "",
                                    serial_numbers: "",
                                  });
                                }}
                              >
                                <option value="">Select product</option>
                                {products.map((product) => (
                                  <option key={product.id} value={product.id}>
                                    {product.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="ib-f ib-s4">
                              <span>Variant</span>
                              <select
                                aria-label="Variant"
                                value={line.variant_id}
                                disabled={
                                  !line.product_id ||
                                  !variantsByProduct[line.product_id]
                                }
                                onChange={(event) => {
                                  const selected = productVariants.find(
                                    (variant) =>
                                      variant.id === event.target.value,
                                  );
                                  setError("");
                                  updateLine(index, {
                                    variant_id: event.target.value,
                                    tracking_mode:
                                      selected?.tracking_mode ?? "none",
                                    tax_rate_id:
                                      line.tax_rate_id ||
                                      products.find(
                                        (product) =>
                                          product.id === line.product_id,
                                      )?.tax_rate_id ||
                                      "",
                                    batch_number: "",
                                    expiry_date: "",
                                    serial_numbers: "",
                                  });
                                }}
                                required
                              >
                                <option value="">
                                  {!line.product_id
                                    ? "Select product first"
                                    : !Object.hasOwn(
                                          variantsByProduct,
                                          line.product_id,
                                        )
                                      ? "Loading variants…"
                                      : productVariants.length === 0
                                        ? "No variants available"
                                        : "Select variant"}
                                </option>
                                {productVariants.map((variant) => (
                                  <option key={variant.id} value={variant.id}>
                                    {variant.name}
                                    {variant.sku ? ` · ${variant.sku}` : ""}
                                    {variant.tracking_mode &&
                                    variant.tracking_mode !== "none"
                                      ? ` · ${variant.tracking_mode} tracked`
                                      : ""}
                                  </option>
                                ))}
                              </select>
                              {fieldErrors[`lines.${index}.variant_id`] ? (
                                <small className="field-error ib-error">
                                  {fieldErrors[`lines.${index}.variant_id`]}
                                </small>
                              ) : null}
                              {fieldErrors[`lines.${index}`] ? (
                                <small className="field-error ib-error">
                                  {fieldErrors[`lines.${index}`]}
                                </small>
                              ) : null}
                            </label>
                          </>
                        ) : (
                          <>
                            <label className="ib-f ib-s5">
                              <span>Service Name</span>
                              <input
                                aria-label="Item name"
                                placeholder="Enter Service Name"
                                value={line.item_name}
                                onChange={(event) =>
                                  updateLine(index, {
                                    item_name: event.target.value,
                                  })
                                }
                                required
                              />
                              {fieldErrors[`lines.${index}.item_name`] ? (
                                <small className="sx-field-error ib-error">
                                  {fieldErrors[`lines.${index}.item_name`]}
                                </small>
                              ) : null}
                              {fieldErrors[`lines.${index}`] ? (
                                <small className="sx-field-error ib-error">
                                  {fieldErrors[`lines.${index}`]}
                                </small>
                              ) : null}
                            </label>
                            <label className="ib-f ib-s2">
                              <span>HSN/SAC</span>
                              <input
                                aria-label="HSN/SAC code"
                                value={line.hsn_sac_code}
                                onChange={(event) =>
                                  updateLine(index, {
                                    hsn_sac_code: event.target.value,
                                  })
                                }
                              />
                              {fieldErrors[`lines.${index}.hsn_sac_code`] ? (
                                <small className="sx-field-error ib-error">
                                  {fieldErrors[`lines.${index}.hsn_sac_code`]}
                                </small>
                              ) : null}
                            </label>
                          </>
                        )}
                        <label
                          className={`ib-f ${manualLine ? "ib-s5" : "ib-s4"}`}
                        >
                          <span>Description</span>
                          <input
                            aria-label="Description"
                            placeholder="Optional details shown on the invoice"
                            value={line.description}
                            onChange={(event) =>
                              updateLine(index, {
                                description: event.target.value,
                              })
                            }
                          />
                          {fieldErrors[`lines.${index}.description`] ? (
                            <small className="sx-field-error ib-error">
                              {fieldErrors[`lines.${index}.description`]}
                            </small>
                          ) : null}
                        </label>

                        <label className="ib-f ib-s2">
                          <span>Quantity</span>
                          <input
                            className="ib-numeric"
                            aria-label="Quantity"
                            inputMode="decimal"
                            value={line.quantity}
                            onChange={(event) =>
                              updateLine(index, {
                                quantity: event.target.value,
                              })
                            }
                          />
                          {fieldErrors[`lines.${index}.quantity`] ? (
                            <small className="sx-field-error ib-error">
                              {fieldErrors[`lines.${index}.quantity`]}
                            </small>
                          ) : null}
                        </label>
                        <label className="ib-f ib-s2">
                          <span>Selling Price</span>
                          <span className="ib-affix ib-affix-prefix">
                            <span className="ib-affix-mark" aria-hidden="true">
                              ₹
                            </span>
                            <input
                              className="ib-numeric"
                              aria-label="Unit price"
                              inputMode="decimal"
                              value={line.unit_price}
                              onChange={(event) =>
                                updateLine(index, {
                                  unit_price: event.target.value,
                                })
                              }
                            />
                          </span>
                          {fieldErrors[`lines.${index}.unit_price`] ? (
                            <small className="sx-field-error ib-error">
                              {fieldErrors[`lines.${index}.unit_price`]}
                            </small>
                          ) : null}
                        </label>
                        <label className="ib-f ib-s2">
                          <span>Discount</span>
                          <span className="ib-affix ib-affix-prefix">
                            <span className="ib-affix-mark" aria-hidden="true">
                              %
                            </span>
                            <input
                              className="ib-numeric"
                              aria-label="Discount %"
                              inputMode="decimal"
                              value={line.discount_percent}
                              onChange={(event) =>
                                updateLine(index, {
                                  discount_percent: event.target.value,
                                })
                              }
                            />
                          </span>
                          {fieldErrors[`lines.${index}.discount_percent`] ? (
                            <small className="sx-field-error ib-error">
                              {fieldErrors[`lines.${index}.discount_percent`]}
                            </small>
                          ) : null}
                        </label>
                        <label className="ib-f ib-s2">
                          <span>Tax %</span>
                          <select
                            aria-label="Tax rate"
                            value={lineTaxRateId(line)}
                            onChange={(event) =>
                              updateLine(index, {
                                tax_rate_id: event.target.value,
                              })
                            }
                          >
                            <option value="">
                              {manualLine
                                ? "Please Select"
                                : "Use product default"}
                            </option>
                            {line.tax_rate_id &&
                            !gstRates.some(
                              (rate) => rate.id === line.tax_rate_id,
                            ) ? (
                              <option value={line.tax_rate_id}>
                                Unavailable tax rate ({line.tax_rate_id})
                              </option>
                            ) : null}
                            {gstRates.map((rate) => (
                              <option key={rate.id} value={rate.id}>
                                {rate.name} ({rate.rate}%)
                              </option>
                            ))}
                          </select>
                          {fieldErrors[`lines.${index}.tax_rate_id`] ? (
                            <small className="sx-field-error ib-error">
                              {fieldErrors[`lines.${index}.tax_rate_id`]}
                            </small>
                          ) : null}
                          {taxRateResult?.error ? (
                            <small className="sx-field-hint ib-error">
                              Tax rates could not be loaded.
                            </small>
                          ) : null}
                        </label>
                      </div>

                      <label className="ib-inclusive">
                        <input
                          type="checkbox"
                          aria-label="Price includes tax"
                          checked={line.tax_inclusive}
                          onChange={(event) =>
                            updateLine(index, {
                              tax_inclusive: event.target.checked,
                            })
                          }
                        />
                        <span>
                          Does the unit price already include tax? If yes,
                          please tick this checkbox.
                        </span>
                      </label>

                      {showTracking ? (
                        <div className="ib-tracking-panel">
                          <p className="ib-tracking-title">
                            {trackingMode === "batch"
                              ? "Batch details"
                              : "Serial details"}
                          </p>
                          <div className="ib-tracking-grid">
                            {trackingMode === "batch" ? (
                              <>
                                <label className="ib-field">
                                  <span>Batch number</span>
                                  <input
                                    value={line.batch_number}
                                    onChange={(event) =>
                                      updateLine(index, {
                                        batch_number: event.target.value,
                                      })
                                    }
                                    required
                                  />
                                  {fieldErrors[
                                    `lines.${index}.batch_number`
                                  ] ? (
                                    <small className="sx-field-error">
                                      {
                                        fieldErrors[
                                          `lines.${index}.batch_number`
                                        ]
                                      }
                                    </small>
                                  ) : null}
                                  <small className="sx-field-hint">
                                    Enter an available batch number for this
                                    variant in the selected warehouse.
                                  </small>
                                </label>
                                <label className="ib-field">
                                  <span>
                                    Expiry date
                                    {documentType === "sales_return"
                                      ? " *"
                                      : ""}
                                  </span>
                                  <input
                                    type="date"
                                    value={line.expiry_date}
                                    onChange={(event) =>
                                      updateLine(index, {
                                        expiry_date: event.target.value,
                                      })
                                    }
                                    required={documentType === "sales_return"}
                                  />
                                  {fieldErrors[`lines.${index}.expiry_date`] ? (
                                    <small className="sx-field-error">
                                      {
                                        fieldErrors[
                                          `lines.${index}.expiry_date`
                                        ]
                                      }
                                    </small>
                                  ) : null}
                                </label>
                              </>
                            ) : null}
                            {trackingMode === "serial" ? (
                              <label className="ib-field ib-tracking-wide">
                                <span>Serial numbers</span>
                                <textarea
                                  value={line.serial_numbers}
                                  onChange={(event) =>
                                    updateLine(index, {
                                      serial_numbers: event.target.value,
                                    })
                                  }
                                  rows={3}
                                  required
                                />
                                {fieldErrors[
                                  `lines.${index}.serial_numbers`
                                ] ? (
                                  <small className="sx-field-error">
                                    {
                                      fieldErrors[
                                        `lines.${index}.serial_numbers`
                                      ]
                                    }
                                  </small>
                                ) : null}
                                <small className="sx-field-hint">
                                  Enter one available serial per unit, separated
                                  by commas or new lines.
                                </small>
                              </label>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
              {fieldErrors.lines ? (
                <p className="sx-field-error sx-pad" role="alert">
                  {fieldErrors.lines}
                </p>
              ) : null}
              {documentType === "sales_invoice" ? (
                <fieldset className="ib-invoice-tax">
                  <legend>Apply TDS or TCS to your invoice</legend>
                  <div className="ib-invoice-tax-options">
                    {(["tds", "tcs"] as const)
                      .filter((type) => type === "tcs" || !id)
                      .map((type) => (
                        <label key={type}>
                          <input
                            type="checkbox"
                            checked={withholdingTax?.type === type}
                            onChange={() => {
                              setWithholdingTax((current) =>
                                current?.type === type
                                  ? null
                                  : { type, rateId: "" },
                              );
                              setTdsPreviewState(null);
                              setTcsPreviewState(null);
                              setFieldErrors((current) => {
                                const next = { ...current };
                                delete next.tds_rate_id;
                                delete next.tcs_rate_id;
                                return next;
                              });
                              setError("");
                            }}
                          />
                          <span>{type.toUpperCase()}</span>
                        </label>
                      ))}
                  </div>
                  {withholdingTax && (withholdingTax.type === "tcs" || !id) ? (
                    <label className="sx-field ib-field ib-invoice-tax-rate">
                      <span>
                        Apply {withholdingTax.type.toUpperCase()} to your
                        Invoice
                      </span>
                      <select
                        aria-label={`${withholdingTax.type.toUpperCase()} section`}
                        aria-invalid={Boolean(
                          fieldErrors[
                            withholdingTax.type === "tds"
                              ? "tds_rate_id"
                              : "tcs_rate_id"
                          ],
                        )}
                        disabled={
                          !taxRateResult ||
                          Boolean(taxRateResult.error) ||
                          withholdingTaxRates.length === 0
                        }
                        value={withholdingTax.rateId}
                        onChange={(event) => {
                          setWithholdingTax((current) =>
                            current
                              ? { ...current, rateId: event.target.value }
                              : current,
                          );
                          setTdsPreviewState(null);
                          setTcsPreviewState(null);
                          setFieldErrors((current) => {
                            const next = { ...current };
                            delete next[
                              withholdingTax.type === "tds"
                                ? "tds_rate_id"
                                : "tcs_rate_id"
                            ];
                            return next;
                          });
                          setError("");
                        }}
                      >
                        <option value="">
                          Select {withholdingTax.type.toUpperCase()} Section
                        </option>
                        {withholdingTaxRates.map((rate) => (
                          <option key={rate.id} value={rate.id}>
                            {rate.type === "tcs"
                              ? `${rate.name} · ${rate.section_code ?? "—"} · ${rate.rate}% · Apply on ${rate.apply_on ?? "—"}`
                              : `${rate.rate}% ${rate.name}`}
                          </option>
                        ))}
                      </select>
                      {taxRateResult?.error ? (
                        <small className="sx-field-error" role="alert">
                          Tax rates could not be loaded.
                        </small>
                      ) : !taxRateResult ? (
                        <small className="sx-field-hint" role="status">
                          Loading tax rates…
                        </small>
                      ) : withholdingTaxRates.length === 0 ? (
                        <small className="sx-field-hint" role="status">
                          No active {withholdingTax.type.toUpperCase()} rates
                          are available.
                        </small>
                      ) : null}
                      {fieldErrors[
                        withholdingTax.type === "tds"
                          ? "tds_rate_id"
                          : "tcs_rate_id"
                      ] ? (
                        <small className="sx-field-error" role="alert">
                          {
                            fieldErrors[
                              withholdingTax.type === "tds"
                                ? "tds_rate_id"
                                : "tcs_rate_id"
                            ]
                          }
                        </small>
                      ) : null}
                    </label>
                  ) : null}
                </fieldset>
              ) : null}
            </section>

            <details
              id="ib-section-additional"
              className="sx-card invoice-card ib-section ib-additional"
              open
            >
              <summary className="ib-section-head ib-additional-head">
                <span className="ib-step" aria-hidden="true">
                  4
                </span>
                <div>
                  <h2>Additional Information</h2>
                  <p>
                    {isSalesDocumentCreationType(documentType)
                      ? "Notes and terms and conditions printed on the document."
                      : "Notes printed on the document."}
                  </p>
                </div>
                {additionalErrorCount > 0 ? (
                  <span className="ib-badge-error">
                    {additionalErrorCount} to fix
                  </span>
                ) : null}
                <span className="ib-chevron" aria-hidden="true">
                  <Icon name="chevron-down" />
                </span>
              </summary>
              <div className="ib-grid ib-grid-2 ib-additional-body">
                <label className="sx-field ib-field">
                  <span>Notes</span>
                  <textarea
                    value={notes}
                    onChange={(event) => {
                      notesEditedRef.current = true;
                      setNotes(event.target.value);
                      setStale(Boolean(savedDocument));
                    }}
                  />
                </label>
                {isSalesDocumentCreationType(documentType) ? (
                  <label className="sx-field ib-field">
                    <span>Terms and Conditions</span>
                    <textarea
                      value={terms}
                      onChange={(event) => {
                        termsEditedRef.current = true;
                        setTerms(event.target.value);
                        setStale(Boolean(savedDocument));
                      }}
                    />
                  </label>
                ) : null}
              </div>
            </details>
          </div>
          <aside className="sx-builder-side invoice-summary-column">
            <div className="sx-card ib-overview">
              <h2>Overview</h2>
              <dl>
                <div>
                  <dt>Invoice</dt>
                  <dd>{documentTypeLabel(documentType)}</dd>
                </div>
                <div>
                  <dt>Customer</dt>
                  <dd className={selectedParty ? "" : "is-empty"}>
                    {selectedParty?.display_name ?? "Not selected"}
                  </dd>
                </div>
                <div>
                  <dt>Date</dt>
                  <dd>
                    {documentDate ? formatDisplayDate(documentDate) : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Due Date</dt>
                  <dd>{dueDate ? formatDisplayDate(dueDate) : "—"}</dd>
                </div>
                <div>
                  <dt>Place of Supply</dt>
                  <dd>{placeOfSupply || "—"}</dd>
                </div>
                <div>
                  <dt>Financial Year</dt>
                  <dd>{selectedYear?.name ?? selectedYear?.id ?? "—"}</dd>
                </div>
              </dl>
            </div>
            <div className="sx-card sx-totals invoice-summary-card ib-summary">
              <h2>Invoice Summary</h2>
              {summaryRows.map((total) => (
                <div className="sx-totals-row" key={total.label}>
                  <span>{total.label}</span>
                  <strong>
                    {total.isText
                      ? total.value
                      : formatIndianRupees(total.value)}
                  </strong>
                </div>
              ))}
              {documentType === "sales_invoice" &&
              (withholdingTax?.type === "tcs" ||
                (!id && withholdingTax?.type === "tds")) ? (
                <div className="sx-totals-row ib-tax-summary-row">
                  <span>{withholdingTax.type.toUpperCase()}</span>
                  <strong>
                    {withholdingTax.type === "tds"
                      ? tdsPreviewData
                        ? formatIndianRupees(tdsPreviewData.tds_total)
                        : tdsPreviewPending
                          ? "Calculating…"
                          : selectedWithholdingTaxRate
                            ? "Unavailable"
                            : "Select a TDS section"
                      : tcsPreviewData
                        ? formatIndianRupees(tcsPreviewData.tcs_total)
                        : tcsPreviewPending
                          ? "Calculating…"
                          : selectedWithholdingTaxRate
                            ? "Unavailable"
                            : "Select a TCS section"}
                  </strong>
                </div>
              ) : null}
              {typeof summaryGrandTotal === "string" ? (
                <div className="sx-totals-grand">
                  <span>
                    {showLiveEstimate && !tcsPreviewData
                      ? "Estimated total"
                      : "Grand total"}
                  </span>
                  <strong>{formatIndianRupees(summaryGrandTotal)}</strong>
                </div>
              ) : null}
              {activeTdsPreview?.status === "error" ? (
                <p className="sx-field-error" role="alert">
                  TDS preview failed: {activeTdsPreview.error}
                </p>
              ) : null}
              {activeTcsPreview?.status === "error" ? (
                <p className="sx-field-error" role="alert">
                  TCS preview failed: {activeTcsPreview.error}
                </p>
              ) : null}
              {showLiveEstimate ? (
                <p className="sx-field-hint" role="status">
                  {tcsPreviewInput
                    ? tcsPreviewPending
                      ? "Calculating TCS and invoice totals from the server…"
                      : tcsPreviewData
                        ? "TCS, grand total, and balance use the server preview; final invoice values come from the create or update response."
                        : activeTcsPreview?.status === "error"
                          ? "Correct the invoice inputs or retry the TCS preview before relying on the totals."
                          : "Select a TCS rate to preview its amount."
                    : tdsPreviewInput
                      ? tdsPreviewPending
                        ? "Calculating TDS and invoice total from the server…"
                        : tdsPreviewData
                          ? "TDS and invoice total use the server preview; final invoice values come from the create response."
                          : activeTdsPreview?.status === "error"
                            ? "Correct the invoice inputs or retry the TDS preview before relying on the total."
                            : "Select a TDS rate to preview its amount."
                      : liveAmountEstimate
                        ? "Please click Save draft to save the invoice details, or click Issue Invoice to proceed with invoice generation."
                        : taxRateResult?.error
                          ? "Tax rates could not be loaded, so a complete estimate cannot be shown."
                          : hasUnavailableTaxRate
                            ? "A selected tax rate is unavailable, so a complete estimate cannot be shown."
                            : "Enter valid quantities, prices, discounts, and rates to see an estimate."}
                </p>
              ) : null}
            </div>
          </aside>
        </div>
        <div className="sx-action-bar invoice-action-bar">
          <div className="sx-action-bar-left">
            {savedDocument && savedDocument.status === "draft" ? (
              <button
                type="button"
                className="sx-btn sx-btn-danger-ghost"
                disabled={busy}
                onClick={() => void deleteDraft()}
              >
                <Icon name="trash" />
                Delete draft
              </button>
            ) : null}
          </div>
          <p className={`ib-action-status is-${saveStatus.tone}`}>
            {saveStatus.text}
          </p>
          <div className="sx-action-bar-right">
            <button
              type="button"
              className="sx-btn cancel-button"
              onClick={() => navigate(listPath)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`sx-btn ${savedDocument ? "sx-btn-secondary" : "sx-btn-primary"}`}
              disabled={busy}
              onClick={() => void saveDraft()}
            >
              {savedDocument ? "Save Changes" : "Save"}
            </button>
            {savedDocument ? (
              <button
                type="button"
                className="sx-btn sx-btn-secondary"
                disabled={busy || previewBusy || stale}
                onClick={() => void preview()}
              >
                {previewBusy ? "Preparing preview…" : "Preview PDF"}
              </button>
            ) : null}
            {savedDocument?.status === "draft" ? (
              <button
                type="button"
                className="sx-btn sx-btn-primary"
                disabled={busy}
                onClick={() => void issue()}
              >
                <Icon name="check" />
                Issue
              </button>
            ) : null}
          </div>
        </div>
      </form>
      {issueConfirmationOpen ? (
        <SalesConfirmationDialog
          title={
            documentType === "sales_invoice"
              ? "Would you like to proceed with issuing this invoice?"
              : "Issue this document?"
          }
          description={
            documentType === "sales_invoice" ? (
              <InvoiceIssuanceConfirmationMessage />
            ) : (
              "Issuing assigns a permanent number, posts accounting entries, and locks this document. The number cannot be reused."
            )
          }
          cancelLabel="Keep draft"
          confirmLabel={
            documentType === "sales_invoice"
              ? "Issue Invoice"
              : "Issue document"
          }
          busyLabel="Issuing…"
          busy={busy}
          onCancel={() => setIssueConfirmationOpen(false)}
          onConfirm={() => void confirmIssue()}
        />
      ) : null}
      {deleteDraftConfirmationOpen ? (
        <SalesConfirmationDialog
          title="Delete this draft?"
          description="This draft will be permanently deleted. This action cannot be undone."
          cancelLabel="Keep draft"
          confirmLabel="Delete draft"
          busyLabel="Deleting…"
          destructive
          busy={busy}
          onCancel={() => setDeleteDraftConfirmationOpen(false)}
          onConfirm={() => void confirmDeleteDraft()}
        />
      ) : null}
      {customerDrawerOpen ? (
        <PartyCreateDrawer
          companyId={companyId}
          permissions={permissions}
          defaultType="customer"
          description="Add the customer and continue building this invoice."
          onClose={closeCustomerDrawer}
          onCreated={handleCustomerCreated}
        />
      ) : null}
    </section>
  );
}

function parseSerialNumbers(value: string): string[] {
  return value
    .split(/[,\r\n]/)
    .map((serial) => serial.trim())
    .filter(Boolean);
}

function validateTrackingDetails(
  lines: LineDraft[],
  variants: SalesVariant[],
  documentType: SalesDocument["document_type"],
): Record<string, string> {
  if (documentType !== "sales_invoice" && documentType !== "sales_return")
    return {};

  const errors: Record<string, string> = {};
  const serialNumbers = new Set<string>();
  let serialCount = 0;
  let lastSerialLine = -1;

  lines.forEach((line, index) => {
    const trackingMode =
      variants.find((variant) => variant.id === line.variant_id)
        ?.tracking_mode ?? line.tracking_mode;

    if (trackingMode === "batch") {
      if (!line.batch_number.trim())
        errors[`lines.${index}.batch_number`] = "Enter a batch number.";
      if (documentType === "sales_return" && !line.expiry_date)
        errors[`lines.${index}.expiry_date`] = "Enter the batch expiry date.";
    }

    if (trackingMode !== "serial") return;
    lastSerialLine = index;

    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      errors[`lines.${index}.quantity`] =
        "Serial-tracked quantities must be whole units.";
    }

    const lineSerials = parseSerialNumbers(line.serial_numbers);
    if (lineSerials.length !== quantity) {
      errors[`lines.${index}.serial_numbers`] =
        "Enter one serial number for each unit.";
    }
    if (
      new Set(lineSerials).size !== lineSerials.length ||
      lineSerials.some((serial) => serialNumbers.has(serial))
    ) {
      errors[`lines.${index}.serial_numbers`] =
        "Serial numbers must be unique within the document.";
    }
    lineSerials.forEach((serial) => serialNumbers.add(serial));
    serialCount += lineSerials.length;
  });

  if (serialCount > 100 && lastSerialLine >= 0)
    errors[`lines.${lastSerialLine}.serial_numbers`] =
      "A document can contain at most 100 serialized units.";

  return errors;
}
