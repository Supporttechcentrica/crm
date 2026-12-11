import { z } from "zod";
import { ApiError, apiRequest, apiUpload } from "../../shared/api/httpClient";
import { getFinancialYearsDataSource } from "../admin/financialYearsDataSource";
import { journalDocumentFileError } from "./journalDocuments";
import {
  journalAccountSchema,
  journalApprovalSchema,
  journalDetailSchema,
  journalFinancialYearSchema,
  journalDocumentSchema,
  journalSchema,
  type JournalAccount,
  type JournalApproval,
  type JournalDetail,
  type JournalDocument,
  type JournalEntry,
  type JournalFinancialYear,
} from "./journalSchemas";
import type { JournalCreateInput, JournalUpdateInput } from "./journalLogic";

export type JournalListParams = {
  name?: string;
  financial_year_id?: string;
  status?: "draft" | "posted";
  from_date?: string;
  to_date?: string;
  per_page: number;
  page: number;
};

export type JournalPage = {
  data: JournalEntry[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

export type PartyJournalTransaction = {
  id: string;
  date?: string;
  amount?: string;
  reference_no?: string | null;
  description?: string | null;
  status?: string;
  party_id?: string;
};

export type JournalAccountsResult = {
  data: JournalAccount[];
  capped: boolean;
};

export type JournalAccountCreateInput = {
  code: string;
  name: string;
};

export type JournalPostResult =
  | { responseStatus: 200; journal: JournalDetail }
  | {
      responseStatus: 202;
      journal: JournalDetail;
      approval: JournalApproval;
    };

export interface JournalDataSource {
  list(
    companyId: string,
    params: JournalListParams,
    signal?: AbortSignal,
  ): Promise<JournalPage>;
  listPartyTransactions(
    companyId: string,
    partyId: string,
    partyType: "customer" | "vendor",
    signal?: AbortSignal,
  ): Promise<PartyJournalTransaction[]>;
  listAccounts(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<JournalAccountsResult>;
  createAccount(
    companyId: string,
    input: JournalAccountCreateInput,
  ): Promise<JournalAccount>;
  listOpenFinancialYears(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<JournalFinancialYear[]>;
  listFinancialYears(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<JournalFinancialYear[]>;
  get(
    companyId: string,
    id: string,
    signal?: AbortSignal,
  ): Promise<JournalDetail>;
  create(companyId: string, input: JournalCreateInput): Promise<JournalDetail>;
  update(
    companyId: string,
    id: string,
    input: JournalUpdateInput,
  ): Promise<JournalDetail>;
  uploadDocument(
    companyId: string,
    id: string,
    file: File,
    title?: string,
  ): Promise<void>;
  listDocuments(
    companyId: string,
    id: string,
    signal?: AbortSignal,
  ): Promise<JournalDocument[]>;
  deleteDocument(companyId: string, documentId: string): Promise<void>;
  post(companyId: string, id: string): Promise<JournalPostResult>;
  deleteDraft(companyId: string, id: string): Promise<void>;
}

function contractError(message: string): ApiError {
  return new ApiError({ status: 502, kind: "contract", message });
}

function journalWritePayload(input: JournalCreateInput | JournalUpdateInput): {
  headers: HeadersInit;
  body: string | FormData;
} {
  const { file, ...fields } = input;
  if (!file) {
    return {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    };
  }
  const fileError = journalDocumentFileError(file);
  if (fileError) throw new ApiError({ status: 422, message: fileError });

  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (key === "lines" && Array.isArray(value)) {
      value.forEach((line, index) => {
        for (const [lineKey, lineValue] of Object.entries(line)) {
          if (lineValue !== undefined) {
            form.append(
              `lines[${index}][${lineKey}]`,
              lineValue === null ? "" : String(lineValue),
            );
          }
        }
      });
    } else {
      form.append(key, value === null ? "" : String(value));
    }
  }
  form.append("file", file);
  return { headers: {}, body: form };
}

function unwrap<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
  const direct = schema.safeParse(value);
  if (direct.success) return direct.data;
  if (isRecord(value) && "data" in value) {
    const wrapped = schema.safeParse(value.data);
    if (wrapped.success) return wrapped.data;
  }
  throw contractError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function numberField(...values: Array<unknown>): number | undefined {
  const value = values.find(
    (candidate) =>
      typeof candidate === "number" ||
      (typeof candidate === "string" && /^\d+$/.test(candidate)),
  );
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function pageParts(
  value: unknown,
  requestedPage: number,
  perPage: number,
): JournalPage {
  const root = isRecord(value) ? value : null;
  const data = root?.data;
  const nested = isRecord(data) ? data : null;
  const rows = Array.isArray(data)
    ? data
    : Array.isArray(nested?.data)
      ? nested.data
      : null;
  if (!rows) {
    throw contractError("The server returned a malformed journal list.");
  }
  const pagination = isRecord(root?.meta)
    ? root.meta
    : isRecord(nested?.meta)
      ? nested.meta
      : (nested ?? root ?? {});
  const parsedRows = z.array(journalSchema).safeParse(rows);
  if (!parsedRows.success) {
    throw contractError("The server returned a malformed journal list.");
  }
  const currentPage =
    numberField(pagination.current_page, root?.current_page) ?? requestedPage;
  const lastPage = numberField(pagination.last_page, root?.last_page);
  const total = numberField(pagination.total, root?.total);
  if (lastPage === undefined || total === undefined) {
    throw contractError(
      "The server returned journal rows without page totals.",
    );
  }
  return {
    data: parsedRows.data,
    current_page: currentPage,
    last_page: Math.max(1, lastPage),
    per_page: numberField(pagination.per_page, root?.per_page) ?? perPage,
    total,
  };
}

const partyJournalTransactionSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    date: z.string().optional(),
    amount: z.union([z.string(), z.number()]).transform(String).optional(),
    reference_no: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    status: z.string().optional(),
    party_id: z.union([z.string(), z.number()]).transform(String).optional(),
  })
  .passthrough();

function partyTransactionPage(value: unknown): {
  data: PartyJournalTransaction[];
  lastPage: number;
} {
  const root = isRecord(value) ? value : null;
  const nested = isRecord(root?.data) ? root.data : null;
  const rows = Array.isArray(root?.data)
    ? root.data
    : Array.isArray(nested?.data)
      ? nested.data
      : null;
  const lastPage = numberField(root?.last_page, nested?.last_page);
  const parsedRows = z.array(partyJournalTransactionSchema).safeParse(rows);
  if (!parsedRows.success || lastPage === undefined) {
    throw contractError(
      "The server returned a malformed party transaction list.",
    );
  }
  return {
    data: parsedRows.data,
    lastPage: Math.max(1, lastPage),
  };
}

const vendorJournalVoucherSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    jv_number: z.string().optional(),
    document_number: z.string().optional(),
    entry_date: z.string().optional(),
    jv_reference: z.string().nullable().optional(),
    reference: z.string().nullable().optional(),
    jv_status: z.string().optional(),
    status: z.string().optional(),
    total_debit: z.union([z.string(), z.number()]).transform(String).optional(),
    party_id: z.union([z.string(), z.number()]).transform(String).optional(),
    vendor_party_document: z
      .object({
        vendor_id: z
          .union([z.string(), z.number()])
          .transform(String)
          .optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough()
  .refine(
    (row) =>
      (row.jv_number ?? row.document_number) !== undefined &&
      (row.jv_status ?? row.status) !== undefined,
  );

function vendorJournalVoucherPage(
  value: unknown,
  vendorId: string,
): {
  data: PartyJournalTransaction[];
  lastPage?: number;
  nextCursor?: string | null;
} {
  const root = isRecord(value) ? value : null;
  const rows = z.array(vendorJournalVoucherSchema).safeParse(root?.data);
  const meta = isRecord(root?.meta) ? root.meta : null;
  const lastPage = numberField(meta?.last_page, root?.last_page);
  const cursorValue = root?.next_cursor;
  const nextCursor =
    typeof cursorValue === "string"
      ? cursorValue
      : cursorValue === null
        ? null
        : undefined;
  const hasCursor = nextCursor !== undefined;
  if (!rows.success || (lastPage === undefined && !hasCursor)) {
    throw contractError("The server returned a malformed vendor JV list.");
  }
  return {
    data: rows.data.map((row) => ({
      id: row.id,
      date: row.entry_date,
      amount: row.total_debit,
      reference_no: row.jv_number ?? row.document_number ?? null,
      description: row.jv_reference ?? row.reference ?? null,
      status: row.jv_status ?? row.status,
      party_id:
        row.party_id ?? row.vendor_party_document?.vendor_id ?? vendorId,
    })),
    lastPage: lastPage === undefined ? undefined : Math.max(1, lastPage),
    nextCursor: lastPage === undefined && hasCursor ? nextCursor : undefined,
  };
}

function parseAccountPage(value: unknown): {
  rows: JournalAccount[];
  lastPage?: number;
} {
  const root = isRecord(value) ? value : null;
  const data = root?.data;
  const nested = isRecord(data) ? data : null;
  const rows = Array.isArray(value)
    ? value
    : Array.isArray(data)
      ? data
      : Array.isArray(nested?.data)
        ? nested.data
        : null;
  const parsed = z.array(journalAccountSchema).safeParse(rows);
  if (!parsed.success) {
    throw contractError("The server returned a malformed account list.");
  }
  const pagination = isRecord(root?.meta)
    ? root.meta
    : isRecord(nested?.meta)
      ? nested.meta
      : (nested ?? root ?? {});
  return {
    rows: parsed.data,
    lastPage: numberField(pagination.last_page, root?.last_page),
  };
}

export class RealJournalDataSource implements JournalDataSource {
  async list(
    companyId: string,
    params: JournalListParams,
    signal?: AbortSignal,
  ): Promise<JournalPage> {
    const query = new URLSearchParams({
      per_page: String(params.per_page),
      page: String(params.page),
    });
    const name = params.name?.trim();
    if (name) query.set("name", name);
    if (params.financial_year_id)
      query.set("financial_year_id", params.financial_year_id);
    if (params.status) query.set("status", params.status);
    if (params.from_date) query.set("from_date", params.from_date);
    if (params.to_date) query.set("to_date", params.to_date);
    const response = await apiRequest<unknown>(`/api/v1/journals?${query}`, {
      scope: "company",
      companyId,
      signal,
    });
    return pageParts(response, params.page, params.per_page);
  }

  async listPartyTransactions(
    companyId: string,
    partyId: string,
    partyType: "customer" | "vendor",
    signal?: AbortSignal,
  ): Promise<PartyJournalTransaction[]> {
    const transactions: PartyJournalTransaction[] = [];
    if (partyType === "vendor") {
      let page = 1;
      let cursor: string | undefined;
      const seenCursors = new Set<string>();
      while (true) {
        if (signal?.aborted) return transactions;
        const query = new URLSearchParams({ per_page: "100" });
        if (cursor) query.set("cursor", cursor);
        else if (page > 1) query.set("page", String(page));
        const response = await apiRequest<unknown>(
          `/api/v1/vendors/${encodeURIComponent(partyId)}/journal-vouchers?${query}`,
          { scope: "company", companyId, signal },
        );
        const result = vendorJournalVoucherPage(response, partyId);
        transactions.push(...result.data);
        if (result.nextCursor !== undefined) {
          if (result.nextCursor === null) return transactions;
          if (seenCursors.has(result.nextCursor)) {
            throw contractError(
              "The server returned a repeated vendor JV cursor.",
            );
          }
          seenCursors.add(result.nextCursor);
          cursor = result.nextCursor;
          continue;
        }
        if (result.lastPage === undefined || page >= result.lastPage) break;
        page += 1;
      }
      return transactions;
    }

    let lastPage = 1;
    for (let page = 1; page <= lastPage; page += 1) {
      if (signal?.aborted) return transactions;
      const query = new URLSearchParams({
        party_id: partyId,
        party_type: partyType,
        source: "journal",
        per_page: "100",
        page: String(page),
      });
      const response = await apiRequest<unknown>(
        `/api/v1/transactions?${query}`,
        { scope: "company", companyId, signal },
      );
      const result = partyTransactionPage(response);
      transactions.push(...result.data);
      lastPage = result.lastPage;
    }
    return transactions;
  }

  async listAccounts(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<JournalAccountsResult> {
    const accounts: JournalAccount[] = [];
    let capped = false;
    for (let page = 1; page <= 10; page += 1) {
      const query = new URLSearchParams({
        is_active: "true",
        per_page: "100",
        page: String(page),
      });
      const response = await apiRequest<unknown>(`/api/v1/accounts?${query}`, {
        scope: "company",
        companyId,
        signal,
      });
      const result = parseAccountPage(response);
      accounts.push(
        ...result.rows.filter(
          (account) => account.is_active === true && account.is_group === false,
        ),
      );
      if (result.lastPage !== undefined) {
        if (page >= result.lastPage) break;
        if (page === 10) capped = true;
      } else if (result.rows.length < 100) {
        break;
      } else if (page === 10) {
        capped = true;
      }
    }
    return { data: accounts, capped };
  }

  async createAccount(
    companyId: string,
    input: JournalAccountCreateInput,
  ): Promise<JournalAccount> {
    const response = await apiRequest<unknown>("/api/v1/accounts", {
      scope: "company",
      companyId,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, type: "asset" }),
    });
    const value =
      isRecord(response) && "data" in response ? response.data : response;
    if (!isRecord(value)) {
      throw contractError("The server returned a malformed created account.");
    }
    const accountId = z
      .union([z.string(), z.number()])
      .transform(String)
      .safeParse(value.id);
    if (!accountId.success) {
      throw contractError(
        "The server returned a created account without an ID.",
      );
    }
    const parsedAccount = journalAccountSchema.safeParse(value);
    if (parsedAccount.success) return parsedAccount.data;
    return {
      id: accountId.data,
      code: input.code,
      name: input.name,
      type: "asset",
      is_active: true,
      is_group: false,
    };
  }

  async listFinancialYears(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<JournalFinancialYear[]> {
    const source = await getFinancialYearsDataSource();
    const years = await source.list(companyId, signal);
    return years.map((year) => {
      const parsed = journalFinancialYearSchema.safeParse(year);
      if (!parsed.success) {
        throw contractError(
          "The server returned malformed financial-year data.",
        );
      }
      return parsed.data;
    });
  }

  async listOpenFinancialYears(
    companyId: string,
    signal?: AbortSignal,
  ): Promise<JournalFinancialYear[]> {
    return (await this.listFinancialYears(companyId, signal)).filter(
      (year) => year.status === "open",
    );
  }

  async get(
    companyId: string,
    id: string,
    signal?: AbortSignal,
  ): Promise<JournalDetail> {
    const response = await apiRequest<unknown>(
      `/api/v1/journals/${encodeURIComponent(id)}`,
      { scope: "company", companyId, signal },
    );
    return unwrap(
      journalDetailSchema,
      response,
      "The server returned a malformed journal voucher.",
    );
  }

  async create(
    companyId: string,
    input: JournalCreateInput,
  ): Promise<JournalDetail> {
    const payload = journalWritePayload(input);
    const response = await apiRequest<unknown>("/api/v1/journals", {
      scope: "company",
      companyId,
      method: "POST",
      ...payload,
    });
    return unwrap(
      journalDetailSchema,
      response,
      "The server returned a malformed created journal voucher.",
    );
  }

  async update(
    companyId: string,
    id: string,
    input: JournalUpdateInput,
  ): Promise<JournalDetail> {
    const payload = journalWritePayload(input);
    const response = await apiRequest<unknown>(
      `/api/v1/journals/${encodeURIComponent(id)}`,
      {
        scope: "company",
        companyId,
        method: "PATCH",
        ...payload,
      },
    );
    return unwrap(
      journalDetailSchema,
      response,
      "The server returned a malformed updated journal voucher.",
    );
  }

  async uploadDocument(
    companyId: string,
    id: string,
    file: File,
    title?: string,
  ): Promise<void> {
    const fileError = journalDocumentFileError(file);
    if (fileError) {
      throw new ApiError({ status: 422, message: fileError });
    }
    const form = new FormData();
    form.append("file", file);
    form.append("type", "journal_voucher");
    if (title?.trim()) form.append("title", title.trim());
    await apiUpload<unknown>(
      `/api/v1/journals/${encodeURIComponent(id)}/documents`,
      form,
      { scope: "company", companyId },
    );
  }

  async listDocuments(
    companyId: string,
    id: string,
    signal?: AbortSignal,
  ): Promise<JournalDocument[]> {
    const response = await apiRequest<unknown>(
      `/api/v1/journals/${encodeURIComponent(id)}/documents`,
      { scope: "company", companyId, signal },
    );
    const value =
      isRecord(response) && "data" in response ? response.data : response;
    const rows =
      Array.isArray(value) || (isRecord(value) && Array.isArray(value.data))
        ? Array.isArray(value)
          ? value
          : value.data
        : null;
    const parsed = z.array(journalDocumentSchema).safeParse(rows);
    if (!parsed.success) {
      throw contractError("The server returned malformed journal documents.");
    }
    return parsed.data;
  }

  async deleteDocument(companyId: string, documentId: string): Promise<void> {
    await apiRequest<void>(
      `/api/v1/documents/${encodeURIComponent(documentId)}`,
      {
        scope: "company",
        companyId,
        method: "DELETE",
        parseJson: false,
      },
    );
  }

  async post(companyId: string, id: string): Promise<JournalPostResult> {
    let responseStatus = 0;
    const response = await apiRequest<unknown>(
      `/api/v1/journals/${encodeURIComponent(id)}/post`,
      {
        scope: "company",
        companyId,
        method: "POST",
        onResponse: (result) => {
          responseStatus = result.status;
        },
      },
    );
    const envelope = isRecord(response) ? response : null;
    const journal = unwrap(
      journalDetailSchema,
      response,
      "The server returned a malformed journal-post response.",
    );
    if (responseStatus === 202) {
      const approval = journalApprovalSchema.safeParse(envelope?.approval);
      if (!approval.success || approval.data.status !== "pending") {
        throw contractError(
          "The server returned a malformed journal approval response.",
        );
      }
      return { responseStatus: 202, journal, approval: approval.data };
    }
    if (responseStatus !== 200 || journal.status !== "posted") {
      throw contractError(
        "The server returned an unexpected journal-post response.",
      );
    }
    return { responseStatus: 200, journal };
  }

  async deleteDraft(companyId: string, id: string): Promise<void> {
    await apiRequest<void>(`/api/v1/journals/${encodeURIComponent(id)}`, {
      scope: "company",
      companyId,
      method: "DELETE",
      parseJson: false,
    });
  }
}

export async function getJournalDataSource(): Promise<JournalDataSource> {
  if (!import.meta.env.DEV || import.meta.env.VITE_USE_MOCK_API !== "true") {
    return new RealJournalDataSource();
  }
  const module = await import("./journalMockDataSource");
  return new module.MockJournalDataSource();
}
