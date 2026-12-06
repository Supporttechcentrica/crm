import { useEffect, useState } from "react";
import { getApiErrorMessage } from "../../shared/lib/userMessages";
import { getSalesDataSource } from "../sales/salesDataSource";
import {
  mapRecentInvoice,
  type RecentInvoiceStatus,
} from "./useRecentInvoices";

export type InvoiceStatusStats = {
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
  paid: 0,
  pending: 0,
  overdue: 0,
  cancelled: 0,
};

function incrementStatus(
  stats: InvoiceStatusStats,
  status: RecentInvoiceStatus,
): void {
  if (status === "paid") stats.paid += 1;
  else if (status === "overdue") stats.overdue += 1;
  else if (status === "cancelled") stats.cancelled += 1;
  else if (status === "partial" || status === "unpaid") stats.pending += 1;
}

async function loadInvoiceStatusStats(
  companyId: string,
  asOfDate: string,
  fromDate: string,
  toDate: string,
  signal: AbortSignal,
): Promise<InvoiceStatusStats> {
  const source = await getSalesDataSource();
  const stats = { ...emptyStats };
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
      incrementStatus(stats, mapRecentInvoice(invoice, asOfDate).status);
    }

    cursor = result.next_cursor ?? undefined;
    if (cursor && visitedCursors.has(cursor)) {
      throw new Error("Invoice pagination returned a repeated cursor.");
    }
    if (cursor) visitedCursors.add(cursor);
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
    void loadInvoiceStatusStats(
      companyId,
      asOfDate,
      fromDate,
      toDate,
      controller.signal,
    )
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
