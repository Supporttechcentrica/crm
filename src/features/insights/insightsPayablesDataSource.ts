import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";
import {
  getJournalDataSource,
  type PartyJournalTransaction,
} from "../accounting/journalDataSource";

const id = z.union([z.string(), z.number()]).transform(String);
const money = z.union([z.string(), z.number()]).transform(String);

const outstandingPayableSchema = z
  .object({
    id,
    vendor_id: id,
    document_number: z.string().nullable().optional(),
    document_date: z.string().nullable().optional(),
    due_date: z.string().nullable().optional(),
    balance: money,
    days_overdue: z.number().optional(),
    aging_bucket: z
      .enum(["current", "1_30", "31_60", "61_90", "over_90"])
      .optional(),
    party: z
      .object({
        id: id.optional(),
        display_name: z.string().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();

export type OutstandingPayable = z.infer<typeof outstandingPayableSchema>;

const outstandingPayablesResponseSchema = z
  .object({
    data: z
      .object({
        data: z.array(outstandingPayableSchema),
        next_cursor: z.string().nullable(),
      })
      .passthrough(),
  })
  .passthrough();

const vendorSchema = z
  .object({
    id,
    display_name: z.string(),
  })
  .passthrough();

const vendorPageSchema = z
  .object({
    data: z.array(vendorSchema),
    last_page: z.number().int().min(1),
  })
  .passthrough();

export type VendorJournalGroup = {
  vendorId: string;
  vendorName: string;
  vouchers: PartyJournalTransaction[];
};

function contractError(message: string): ApiError {
  return new ApiError({ status: 502, kind: "contract", message });
}

export async function getOutstandingPayablesPage(
  companyId: string,
  asOfDate: string,
  cursor?: string,
  signal?: AbortSignal,
): Promise<{ data: OutstandingPayable[]; nextCursor: string | null }> {
  const query = new URLSearchParams({
    direction: "payable",
    as_of_date: asOfDate,
    per_page: "25",
  });
  if (cursor) query.set("cursor", cursor);

  const response = await apiRequest<unknown>(
    `/api/v1/payments/outstanding-aging?${query}`,
    { scope: "company", companyId, signal },
  );
  const parsed = outstandingPayablesResponseSchema.safeParse(response);
  if (!parsed.success) {
    throw contractError(
      "The server returned a malformed payable aging response.",
    );
  }
  return {
    data: parsed.data.data.data,
    nextCursor: parsed.data.data.next_cursor,
  };
}

async function getVendors(
  companyId: string,
  signal?: AbortSignal,
): Promise<Array<{ id: string; displayName: string }>> {
  const vendors: Array<{ id: string; displayName: string }> = [];
  let lastPage = 1;
  for (let page = 1; page <= lastPage; page += 1) {
    if (signal?.aborted) return vendors;
    const query = new URLSearchParams({
      per_page: "100",
      direction: "asc",
    });
    if (page > 1) query.set("page", String(page));
    const response = await apiRequest<unknown>(`/api/v1/vendors?${query}`, {
      scope: "company",
      companyId,
      signal,
    });
    const parsed = vendorPageSchema.safeParse(response);
    if (!parsed.success) {
      throw contractError("The server returned a malformed vendor list.");
    }
    vendors.push(
      ...parsed.data.data.map((vendor) => ({
        id: vendor.id,
        displayName: vendor.display_name,
      })),
    );
    lastPage = parsed.data.last_page;
  }
  return vendors;
}

export async function getVendorJournalHistory(
  companyId: string,
  signal?: AbortSignal,
): Promise<VendorJournalGroup[]> {
  const vendors = await getVendors(companyId, signal);
  const journalDataSource = await getJournalDataSource();
  const groups: VendorJournalGroup[] = [];
  const batchSize = 5;

  for (let start = 0; start < vendors.length; start += batchSize) {
    if (signal?.aborted) return groups;
    const batch = vendors.slice(start, start + batchSize);
    const results = await Promise.all(
      batch.map(async (vendor) => ({
        vendorId: vendor.id,
        vendorName: vendor.displayName,
        vouchers: await journalDataSource.listPartyTransactions(
          companyId,
          vendor.id,
          "vendor",
          signal,
        ),
      })),
    );
    groups.push(...results);
  }

  return groups;
}
