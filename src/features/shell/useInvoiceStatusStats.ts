import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import {
  getSalesDataSource,
  type SalesDocument,
} from "../sales/salesDataSource";

export type InvoiceStatusStats = {
  total: number;
  paid: number;
  pending: number;
  overdue: number;
  cancelled: number;
};

type StatsResult = {
  key: string;
  stats?: InvoiceStatusStats;
  error?: string;
} | null;

const emptyStats: InvoiceStatusStats = {
  total: 0,
  paid: 0,
  pending: 0,
  overdue: 0,
  cancelled: 0,
};

function incrementStatus(
  stats: InvoiceStatusStats,
  invoice: Pick<SalesDocument, "payment_status" | "due_status">,
): void {
  if (invoice.payment_status === "paid") stats.paid += 1;
  if (invoice.due_status === "pending") stats.pending += 1;
  if (invoice.due_status === "overdue") stats.overdue += 1;
}

async function loadInvoiceStatusStats(
  companyId: string,
  fromDate: string,
  toDate: string,
  signal: AbortSignal,
): Promise<InvoiceStatusStats> {
  const source = await getSalesDataSource();
  const stats = { ...emptyStats };
  const seenInvoiceIds = new Set<string>();
  let cursor: string | undefined;
  const visitedCursors = new Set<string>();

  do {
    const result = await source.list(
      companyId,
      {
        document_type: "sales_invoice",
        from_date: fromDate,
        to_date: toDate,
        per_page: 100,
        cursor,
      },
      signal,
    );
    for (const invoice of result.data) {
      if (!seenInvoiceIds.has(invoice.id)) {
        stats.total += 1;
        seenInvoiceIds.add(invoice.id);
      }
      incrementStatus(stats, invoice);
    }

    cursor = result.next_cursor ?? undefined;
    if (cursor && visitedCursors.has(cursor)) {
      throw new Error("Invoice pagination returned a repeated cursor.");
    }
    if (cursor) visitedCursors.add(cursor);
  } while (cursor && !signal.aborted);

  if (signal.aborted) return stats;

  cursor = undefined;
  const cancelledCursors = new Set<string>();
  const cancelledInvoiceIds = new Set<string>();
  do {
    const result = await source.list(
      companyId,
      {
        document_type: "sales_invoice",
        status: "cancelled",
        from_date: fromDate,
        to_date: toDate,
        per_page: 100,
        cursor,
      },
      signal,
    );
    for (const invoice of result.data) {
      if (invoice.status !== "cancelled" || cancelledInvoiceIds.has(invoice.id))
        continue;
      stats.cancelled += 1;
      cancelledInvoiceIds.add(invoice.id);
      if (!seenInvoiceIds.has(invoice.id)) {
        stats.total += 1;
        seenInvoiceIds.add(invoice.id);
      }
    }

    cursor = result.next_cursor ?? undefined;
    if (cursor && cancelledCursors.has(cursor)) {
      throw new Error(
        "Cancelled invoice pagination returned a repeated cursor.",
      );
    }
    if (cursor) cancelledCursors.add(cursor);
  } while (cursor && !signal.aborted);

  return stats;
}

export function useInvoiceStatusStats(
  companyId: string,
  asOfDate: string,
  fromDate: string,
  toDate: string,
  enabled: boolean,
) {
  const key = JSON.stringify([companyId, asOfDate, fromDate, toDate]);
  const [result, setResult] = useState<StatsResult>(null);
  const current = result?.key === key ? result : null;

  useEffect(() => {
    if (!enabled || !companyId) return undefined;
    const controller = new AbortController();
    void loadInvoiceStatusStats(companyId, fromDate, toDate, controller.signal)
      .then((stats) => {
        if (!controller.signal.aborted) setResult({ key, stats });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            key,
            error: getApiErrorMessage(
              error,
              "Invoice status counts could not be loaded.",
            ),
          });
        }
      });
    return () => controller.abort();
  }, [asOfDate, companyId, enabled, fromDate, key, toDate]);

  return {
    stats: enabled ? current?.stats : undefined,
    error: enabled ? current?.error : undefined,
    loading: enabled && current === null,
  };
}

export function invoiceStatusPercentage(count: number, total: number): number {
  return total === 0 ? 0 : Math.round((count / total) * 100);
}
