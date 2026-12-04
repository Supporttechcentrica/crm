import { z } from "zod";
import {
  ApiError,
  apiDownload,
  apiRequest,
  apiUpload,
} from "../../shared/api/httpClient";

export type PartyDocumentStatus =
  | "not_entered"
  | "entered"
  | "partially_paid"
  | "paid"
  | "disputed"
  | "cancelled";

export type PartyDocumentType =
  | "bill"
  | "invoice"
  | "agreement"
  | "expense"
  | "credit_note"
  | "debit_note"
  | "other";

export type PartyDocument = {
  id: string;
  party_id: string;
  type: PartyDocumentType;
  title: string;
  file_name: string;
  mime_type?: string | null;
  status: PartyDocumentStatus;
  invoice_no?: string | null;
  invoice_date?: string | null;
  amount?: string | number | null;
  paid_amount?: string | number | null;
  balance?: string | number | null;
  received_on: string;
  waiting_days?: number | null;
  delay_note?: string | null;
  due_date?: string | null;
  is_overdue?: boolean;
  aging_bucket?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  payment_terms_days?: number | null;
  reason?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
};

export type PendingSummary = {
  party_type: "vendor" | "customer";
  official_outstanding: string | number;
  overdue: { amount: string | number; count: number };
  due_in_7_days: { amount: string | number; count: number };
  awaiting_entry: {
    count: number;
    total: string | number;
    oldest_days: number | null;
  };
  agreements_expiring_soon: Array<{
    id: string;
    title: string;
    end_date: string;
    [key: string]: unknown;
  }>;
};

export type PartyDocumentsPage = {
  data: PartyDocument[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

export type PartyDocumentFilters = {
  status?: PartyDocumentStatus | "";
  type?: PartyDocumentType | "";
  date_from?: string;
  date_to?: string;
  page?: number;
  per_page?: number;
};

export type PartyDocumentInput = Record<string, string | number | null>;

const documentStatus = z.enum([
  "not_entered",
  "entered",
  "partially_paid",
  "paid",
  "disputed",
  "cancelled",
]);
const documentSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    party_id: z.union([z.string(), z.number()]).transform(String),
    type: z.string(),
    title: z.string(),
    file_name: z.string(),
    received_on: z.string(),
    status: documentStatus,
  })
  .passthrough();

function contractError(): ApiError {
  return new ApiError({
    status: 502,
    kind: "contract",
    message: "The server returned a malformed party document response.",
  });
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function unwrap(value: unknown, key: "data" | "summary" | "logs" = "data") {
  let current = record(value);
  for (let depth = 0; current && depth < 3; depth += 1) {
    const next =
      record(current[key]) ??
      (key === "data" ? undefined : record(current.data));
    if (!next) return current;
    current = next;
  }
  return current ?? {};
}

function parseDocument(value: unknown): PartyDocument {
  const parsed = documentSchema.safeParse(unwrap(value));
  if (!parsed.success) throw contractError();
  return parsed.data as PartyDocument;
}

function partyUrl(partyId: string, suffix: string) {
  return `/api/v1/parties/${encodeURIComponent(partyId)}/documents${suffix}`;
}

export interface PartyDocumentsDataSource {
  summary(partyId: string, signal?: AbortSignal): Promise<PendingSummary>;
  list(
    partyId: string,
    filters: PartyDocumentFilters,
    signal?: AbortSignal,
  ): Promise<PartyDocumentsPage>;
  upload(partyId: string, input: FormData): Promise<PartyDocument>;
  update(
    partyId: string,
    documentId: string,
    input: PartyDocumentInput,
  ): Promise<PartyDocument>;
  remove(partyId: string, documentId: string): Promise<void>;
  enter(
    partyId: string,
    documentId: string,
    input: PartyDocumentInput,
  ): Promise<PartyDocument>;
  recordPayment(
    partyId: string,
    documentId: string,
    input: PartyDocumentInput,
  ): Promise<PartyDocument>;
  cancel(
    partyId: string,
    documentId: string,
    reason: string,
  ): Promise<PartyDocument>;
  dispute(
    partyId: string,
    documentId: string,
    reason: string,
  ): Promise<PartyDocument>;
  download(partyId: string, documentId: string): Promise<Blob>;
  logs(partyId: string, documentId: string): Promise<DocumentLog[]>;
}

export type DocumentLog = {
  id: string;
  who?: string | null;
  what?: string | null;
  when: string;
  old_value?: unknown;
  new_value?: unknown;
  [key: string]: unknown;
};

export class RealPartyDocumentsDataSource implements PartyDocumentsDataSource {
  private readonly companyId: string;

  constructor(companyId: string) {
    this.companyId = companyId;
  }

  async summary(partyId: string, signal?: AbortSignal) {
    const response = await apiRequest<unknown>(
      `/api/v1/parties/${encodeURIComponent(partyId)}/pending-summary`,
      { scope: "company", companyId: this.companyId, signal },
    );
    const data = unwrap(response, "summary");
    if (
      typeof data.official_outstanding !== "string" &&
      typeof data.official_outstanding !== "number"
    ) {
      throw contractError();
    }
    return data as unknown as PendingSummary;
  }

  async list(
    partyId: string,
    filters: PartyDocumentFilters,
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== "") query.set(key, String(value));
    }
    query.set("sort", "received_on");
    query.set("direction", "desc");
    const response = record(
      await apiRequest<unknown>(`${partyUrl(partyId, `?${query}`)}`, {
        scope: "company",
        companyId: this.companyId,
        signal,
      }),
    );
    const payload = record(response?.data) ?? response;
    if (!Array.isArray(payload?.data)) throw contractError();
    const documents = payload.data.map(parseDocument);
    return {
      data: documents,
      current_page: Number(payload.current_page ?? filters.page ?? 1),
      last_page: Number(payload.last_page ?? 1),
      per_page: Number(payload.per_page ?? filters.per_page ?? 10),
      total: Number(payload.total ?? documents.length),
    };
  }

  async upload(partyId: string, input: FormData) {
    return parseDocument(
      await apiUpload<unknown>(partyUrl(partyId, ""), input, {
        scope: "company",
        companyId: this.companyId,
      }),
    );
  }

  async update(partyId: string, documentId: string, input: PartyDocumentInput) {
    return parseDocument(
      await apiRequest<unknown>(
        partyUrl(partyId, `/${encodeURIComponent(documentId)}`),
        {
          scope: "company",
          companyId: this.companyId,
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      ),
    );
  }

  async remove(partyId: string, documentId: string) {
    await apiRequest<void>(
      partyUrl(partyId, `/${encodeURIComponent(documentId)}`),
      { scope: "company", companyId: this.companyId, method: "DELETE" },
    );
  }

  async enter(partyId: string, documentId: string, input: PartyDocumentInput) {
    return this.action(partyId, documentId, "enter", input);
  }

  async recordPayment(
    partyId: string,
    documentId: string,
    input: PartyDocumentInput,
  ) {
    return this.action(partyId, documentId, "payments", input);
  }

  async cancel(partyId: string, documentId: string, reason: string) {
    return this.action(partyId, documentId, "cancel", { reason });
  }

  async dispute(partyId: string, documentId: string, reason: string) {
    return this.action(partyId, documentId, "dispute", { reason });
  }

  async download(partyId: string, documentId: string) {
    return apiDownload(
      partyUrl(partyId, `/${encodeURIComponent(documentId)}/download`),
      { scope: "company", companyId: this.companyId },
    );
  }

  async logs(partyId: string, documentId: string) {
    const response = record(
      await apiRequest<unknown>(
        partyUrl(partyId, `/${encodeURIComponent(documentId)}/logs`),
        { scope: "company", companyId: this.companyId },
      ),
    );
    const rows = response?.data ?? response?.logs;
    if (!Array.isArray(rows)) throw contractError();
    return rows as DocumentLog[];
  }

  private async action(
    partyId: string,
    documentId: string,
    action: "enter" | "payments" | "cancel" | "dispute",
    input: PartyDocumentInput,
  ) {
    return parseDocument(
      await apiRequest<unknown>(
        partyUrl(partyId, `/${encodeURIComponent(documentId)}/${action}`),
        {
          scope: "company",
          companyId: this.companyId,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      ),
    );
  }
}

export function getPartyDocumentsDataSource(companyId: string) {
  return new RealPartyDocumentsDataSource(companyId);
}
