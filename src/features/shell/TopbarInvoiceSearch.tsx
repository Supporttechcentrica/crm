import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { ApiError, apiRequest } from "../../shared/api/httpClient";
import { formatIndianRupees } from "../../shared/lib/money";
import { getApiErrorMessage } from "../../shared/lib/userMessages";

const moneyValueSchema = z.union([z.string(), z.number()]).transform(String);

const partySchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String).optional(),
    display_name: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    legal_name: z.string().nullable().optional(),
  })
  .passthrough();

const invoiceMatchSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    document_number: z.string().nullable().optional(),
    invoice_number: z.string().nullable().optional(),
    number: z.string().nullable().optional(),
    document_date: z.string().nullable().optional(),
    status: z.string().nullable().optional(),
    party_name: z.string().nullable().optional(),
    party: partySchema.nullable().optional(),
    customer: partySchema.nullable().optional(),
    vendor: partySchema.nullable().optional(),
    total_amount: moneyValueSchema.nullable().optional(),
    grand_total: moneyValueSchema.nullable().optional(),
    total: moneyValueSchema.nullable().optional(),
    amount: moneyValueSchema.nullable().optional(),
    totals: z
      .object({
        grand_total: moneyValueSchema.nullable().optional(),
        total: moneyValueSchema.nullable().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const invoiceSearchResponseSchema = z
  .object({ data: z.array(invoiceMatchSchema) })
  .passthrough();

type InvoiceMatch = z.infer<typeof invoiceMatchSchema> & {
  kind: "customer" | "vendor";
};

type SearchState =
  | { query: string; status: "loading" }
  | { query: string; status: "ready"; results: InvoiceMatch[] }
  | { query: string; status: "error"; message: string }
  | null;

async function searchInvoices(
  companyId: string,
  endpoint: string,
  query: string,
  kind: InvoiceMatch["kind"],
  signal: AbortSignal,
): Promise<InvoiceMatch[]> {
  const params = new URLSearchParams({ q: query, per_page: "5" });
  if (kind === "vendor") params.set("document_type", "purchase_invoice");
  const response = await apiRequest<unknown>(`${endpoint}?${params}`, {
    scope: "company",
    companyId,
    signal,
  });
  const parsed = invoiceSearchResponseSchema.safeParse(response);
  if (!parsed.success) {
    throw new ApiError({
      status: 502,
      kind: "contract",
      message: "The invoice search response was invalid.",
    });
  }
  return parsed.data.data.map((result) => ({ ...result, kind }));
}

function partyName(result: InvoiceMatch): string {
  return (
    result.party_name?.trim() ||
    result.party?.display_name?.trim() ||
    result.party?.name?.trim() ||
    result.party?.legal_name?.trim() ||
    result.customer?.display_name?.trim() ||
    result.customer?.name?.trim() ||
    result.vendor?.display_name?.trim() ||
    result.vendor?.name?.trim() ||
    "Party not specified"
  );
}

function invoiceNumber(result: InvoiceMatch): string {
  return (
    result.document_number?.trim() ||
    result.invoice_number?.trim() ||
    result.number?.trim() ||
    `Invoice ${result.id}`
  );
}

function invoiceAmount(result: InvoiceMatch): string | undefined {
  return (
    result.totals?.grand_total ??
    result.totals?.total ??
    result.grand_total ??
    result.total_amount ??
    result.total ??
    result.amount ??
    undefined
  );
}

function displayDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = value.slice(0, 10);
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? undefined
    : new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(parsed);
}

function errorMessage(error: unknown): string {
  return getApiErrorMessage(
    error,
    "Invoices could not be searched. Please try again.",
  );
}

export function TopbarInvoiceSearch({
  companyId,
  canSearchCustomers,
  canSearchVendors,
}: {
  companyId: string;
  canSearchCustomers: boolean;
  canSearchVendors: boolean;
}) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>(null);
  const normalizedQuery = query.trim();

  useEffect(() => {
    if (
      normalizedQuery.length < 2 ||
      (!canSearchCustomers && !canSearchVendors)
    ) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setState({ query: normalizedQuery, status: "loading" });
      const searches: Promise<InvoiceMatch[]>[] = [];
      if (canSearchCustomers) {
        searches.push(
          searchInvoices(
            companyId,
            "/api/v1/invoices",
            normalizedQuery,
            "customer",
            controller.signal,
          ),
        );
      }
      if (canSearchVendors) {
        searches.push(
          searchInvoices(
            companyId,
            "/api/v1/purchases/documents",
            normalizedQuery,
            "vendor",
            controller.signal,
          ),
        );
      }
      void Promise.all(searches)
        .then((resultSets) => {
          if (!controller.signal.aborted) {
            setState({
              query: normalizedQuery,
              status: "ready",
              results: resultSets.flat(),
            });
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setState({
              query: normalizedQuery,
              status: "error",
              message: errorMessage(error),
            });
          }
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [canSearchCustomers, canSearchVendors, companyId, normalizedQuery]);

  const currentState = state?.query === normalizedQuery ? state : null;
  const resultCount =
    currentState?.status === "ready" ? currentState.results.length : 0;

  if (!companyId || (!canSearchCustomers && !canSearchVendors)) return null;

  return (
    <div className="topbar-invoice-search">
      <label className="topbar-invoice-search-field" htmlFor={inputId}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.8" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <input
          id={inputId}
          type="search"
          aria-label="Search invoice number, customer or vendor"
          role="combobox"
          aria-autocomplete="list"
          aria-controls={`${inputId}-results`}
          aria-expanded={normalizedQuery.length >= 2 && currentState !== null}
          value={query}
          placeholder="Search by transaction, customers, invoice etc."
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button
            type="button"
            className="topbar-invoice-search-clear"
            aria-label="Clear invoice search"
            onClick={() => setQuery("")}
          >
            ×
          </button>
        ) : null}
      </label>
      {normalizedQuery.length >= 2 && currentState ? (
        <div
          className="topbar-invoice-search-results"
          id={`${inputId}-results`}
          aria-label="Invoice search results"
        >
          {currentState.status === "loading" ? (
            <p role="status">Searching invoices…</p>
          ) : currentState.status === "error" ? (
            <p className="is-error" role="alert">
              {currentState.message}
            </p>
          ) : currentState.results.length ? (
            <>
              <span className="topbar-invoice-search-count">
                {resultCount} {resultCount === 1 ? "match" : "matches"}
              </span>
              <ul>
                {currentState.results.map((result) => {
                  const amount = invoiceAmount(result);
                  return (
                    <li key={`${result.kind}-${result.id}`}>
                      <article className="topbar-invoice-search-result">
                        <span
                          className={`topbar-invoice-search-kind is-${result.kind}`}
                        >
                          {result.kind === "customer"
                            ? "Sales invoice"
                            : "Vendor invoice"}
                        </span>
                        <div className="topbar-invoice-search-result-copy">
                          {result.kind === "customer" ? (
                            <Link
                              to={`/invoices/${encodeURIComponent(result.id)}`}
                            >
                              {invoiceNumber(result)}
                            </Link>
                          ) : (
                            <strong>{invoiceNumber(result)}</strong>
                          )}
                          <span>{partyName(result)}</span>
                        </div>
                        <div className="topbar-invoice-search-result-meta">
                          {amount !== undefined ? (
                            <strong>{formatIndianRupees(amount)}</strong>
                          ) : null}
                          <span>
                            {result.status
                              ? result.status.replace(/[_-]+/g, " ")
                              : "Invoice"}
                            {displayDate(result.document_date)
                              ? ` · ${displayDate(result.document_date)}`
                              : ""}
                          </span>
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p role="status">
              Not found. Try another invoice number or party name.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
