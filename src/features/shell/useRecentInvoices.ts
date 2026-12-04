import { useEffect, useState } from "react";
import {
  getSalesDataSource,
  type SalesDocument,
} from "../sales/salesDataSource";

export type RecentInvoiceStatus =
  "paid" | "partial" | "unpaid" | "overdue" | "draft" | "cancelled";

export type RecentInvoiceRow = {
  id: string;
  number: string;
  customer: string;
  createdOn?: string;
  amount: string;
  paid: string;
  paymentMode?: string;
  status: RecentInvoiceStatus;
  dueDate?: string;
};

function deriveStatus(
  status: SalesDocument["status"],
  amount: number,
  paid: number,
  dueDate: string | undefined,
  asOf: string,
): RecentInvoiceStatus {
  if (status === "draft") return "draft";
  if (status === "cancelled") return "cancelled";
  if (amount > 0 && paid >= amount) return "paid";
  if (dueDate && dueDate < asOf) return "overdue";
  if (paid > 0) return "partial";
  return "unpaid";
}

export function mapRecentInvoice(
  row: SalesDocument,
  asOf: string,
): RecentInvoiceRow {
  const amount = row.totals?.grand_total ?? row.totals?.total ?? "0.00";
  const amountValue = Number(amount);
  const paid =
    row.paid_amount ??
    (row.balance == null
      ? "0.00"
      : String(Math.max(0, amountValue - Number(row.balance)).toFixed(2)));
  const dueDate = row.due_date ?? undefined;
  const customer = row.party?.display_name?.trim() || "—";
  return {
    id: row.id,
    number: row.document_number?.trim() || row.number?.trim() || `#${row.id}`,
    customer,
    createdOn: row.document_date,
    amount,
    paid,
    paymentMode: row.payment_mode ?? undefined,
    status: deriveStatus(row.status, amountValue, Number(paid), dueDate, asOf),
    dueDate,
  };
}

type State = {
  key: string;
  rows: RecentInvoiceRow[];
  error: boolean;
} | null;

export function useRecentInvoices(
  companyId: string,
  asOfDate: string,
  enabled: boolean,
) {
  const key = JSON.stringify([companyId, asOfDate]);
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    if (!enabled || !companyId) return;
    const controller = new AbortController();
    void getSalesDataSource()
      .then((source) =>
        source.list(
          companyId,
          { document_type: "sales_invoice", per_page: 6 },
          controller.signal,
        ),
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({
          key,
          error: false,
          rows: result.data
            .slice(0, 6)
            .map((row) => mapRecentInvoice(row, asOfDate)),
        });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ key, rows: [], error: true });
      });
    return () => controller.abort();
  }, [asOfDate, companyId, enabled, key]);

  const current = state?.key === key ? state : null;
  return {
    rows: current?.rows ?? [],
    loading: enabled && current === null,
    error: current?.error ?? false,
  };
}
