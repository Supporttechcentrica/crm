import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
import { formatIndianRupees } from "../../shared/lib/money";
import { can, type Permission } from "../../shared/permissions";
import { MockModeBanner } from "../masters/MockModeBanner";
import { getPartyDataSource } from "../masters/partyDataSource";
import {
  getProductDataSource,
  type Product,
} from "../masters/productDataSource";
import type { Party } from "../masters/types";
import {
  getSalesDataSource,
  newIdempotencyKey,
  type SalesCreateInput,
  type SalesDocument,
  type SalesVariant,
} from "./salesDataSource";
import {
  allowedConversionTargets,
  documentTypeLabel,
  estimateLines,
} from "./salesLogic";
import "./sales.css";

type Props = { permissions: Permission[]; companyId: string };
type LineDraft = {
  product_id: string;
  variant_id: string;
  description: string;
  quantity: string;
  unit_price: string;
  discount_percent: string;
  tax_rate_id: string;
  cess_rate_id: string;
};

const emptyLine: LineDraft = {
  product_id: "",
  variant_id: "",
  description: "",
  quantity: "1.000",
  unit_price: "0.00",
  discount_percent: "0.00",
  tax_rate_id: "",
  cess_rate_id: "",
};

const noProducts: Product[] = [];
const noVariants: Record<string, SalesVariant[]> = {};

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    return error.requestId
      ? `${error.message} Request ID: ${error.requestId}`
      : error.message;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

function StatusChip({ status }: { status: SalesDocument["status"] }) {
  const icon = status === "draft" ? "○" : status === "issued" ? "✓" : "×";
  return (
    <span className={`sales-status is-${status}`}>
      <span aria-hidden="true">{icon}</span>{" "}
      {status[0].toUpperCase() + status.slice(1)}
    </span>
  );
}

export function SalesListPage({ permissions, companyId }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const typeParam = searchParams.get("document_type") ?? "all";
  const statusParam = searchParams.get("status") ?? "all";
  const partyParam = searchParams.get("party_id") ?? "";
  const fromDate = searchParams.get("from_date") ?? "";
  const toDate = searchParams.get("to_date") ?? "";
  const [rows, setRows] = useState<SalesDocument[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [cursor, setCursor] = useState("");
  const [previousCursors, setPreviousCursors] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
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
  const manage = can("sales.manage", permissions);
  const requestKey = JSON.stringify([
    companyId,
    cursor,
    fromDate,
    partyParam,
    reload,
    statusParam,
    toDate,
    typeParam,
  ]);
  const loading = settledRequestKey !== requestKey;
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
            status: statusParam as SalesDocument["status"] | "all",
            party_id: partyParam || undefined,
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
            per_page: 25,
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

  const setFilter = (
    key: "document_type" | "status" | "party_id" | "from_date" | "to_date",
    value: string,
  ) => {
    const next = new URLSearchParams(searchParams);
    if (value === "" || value === "all") next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
    setCursor("");
    setPreviousCursors([]);
  };

  return (
    <section className="sales-page">
      <header className="page-header sales-header">
        <div>
          <p className="eyebrow">Sales</p>
          <h1 tabIndex={-1}>Sales documents</h1>
        </div>
        {manage ? (
          <button
            type="button"
            className="primary-button"
            onClick={() =>
              navigate(
                `/sales/documents/new?type=${typeParam === "all" ? "sales_invoice" : typeParam}`,
              )
            }
          >
            New document
          </button>
        ) : null}
      </header>
      <MockModeBanner />
      <div className="sales-filter-bar">
        <label>
          <span>Document type</span>
          <select
            value={typeParam}
            onChange={(event) => setFilter("document_type", event.target.value)}
          >
            <option value="all">All documents</option>
            {[
              "sales_quote",
              "sales_order",
              "delivery_challan",
              "sales_invoice",
              "sales_return",
              "sales_credit_note",
            ].map((type) => (
              <option key={type} value={type}>
                {documentTypeLabel(type)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select
            value={statusParam}
            onChange={(event) => setFilter("status", event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="issued">Issued</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label>
          <span>Party</span>
          <select
            value={partyParam}
            onChange={(event) => setFilter("party_id", event.target.value)}
          >
            <option value="">All parties</option>
            {parties.map((party) => (
              <option key={party.id} value={party.id}>
                {party.display_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>From date</span>
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFilter("from_date", event.target.value)}
          />
        </label>
        <label>
          <span>To date</span>
          <input
            type="date"
            value={toDate}
            onChange={(event) => setFilter("to_date", event.target.value)}
          />
        </label>
      </div>
      <div className="panel sales-table-panel">
        {loading ? (
          <div className="empty-state" role="status">
            Loading documents…
          </div>
        ) : null}
        {!loading && error ? (
          <div className="empty-state" role="alert">
            <h2>Documents could not be loaded</h2>
            <p>{error}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setReload((value) => value + 1)}
            >
              Retry
            </button>
          </div>
        ) : null}
        {!loading && !error && rows.length === 0 ? (
          <div className="empty-state">
            <h2>No sales documents</h2>
            {manage ? (
              <button
                type="button"
                className="primary-button"
                onClick={() =>
                  navigate("/sales/documents/new?type=sales_invoice")
                }
              >
                New document
              </button>
            ) : null}
          </div>
        ) : null}
        {!loading && !error && rows.length > 0 ? (
          <div className="table-scroll">
            <table className="sales-table">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Type</th>
                  <th>Party</th>
                  <th>Document date</th>
                  <th>Due date</th>
                  <th>Status</th>
                  <th className="number-cell">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link to={`/sales/documents/${row.id}`}>
                        {row.document_number ?? row.number ?? "Draft"}
                      </Link>
                    </td>
                    <td>{documentTypeLabel(row.document_type)}</td>
                    <td>
                      {row.party?.display_name ?? `Party ${row.party_id}`}
                    </td>
                    <td>{row.document_date}</td>
                    <td>{row.due_date ?? "—"}</td>
                    <td>
                      <StatusChip status={row.status} />
                    </td>
                    <td className="number-cell">
                      {(row.totals?.grand_total ?? row.totals?.total)
                        ? formatIndianRupees(
                            row.totals?.grand_total ??
                              row.totals?.total ??
                              "0.00",
                          )
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {!loading && !error ? (
          <div className="sales-pagination">
            <button
              type="button"
              className="secondary-button"
              disabled={previousCursors.length === 0}
              onClick={() => {
                setCursor(previousCursors[previousCursors.length - 1] ?? "");
                setPreviousCursors((current) => current.slice(0, -1));
              }}
            >
              Previous
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={!nextCursor}
              onClick={() => {
                setPreviousCursors((current) => [...current, cursor]);
                setCursor(nextCursor ?? "");
              }}
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function SalesDetailPage({ permissions, companyId }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [document, setDocument] = useState<SalesDocument | null>(null);
  const [requestError, setRequestError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [settledRequestKey, setSettledRequestKey] = useState<string | null>(
    null,
  );
  const requestKey = JSON.stringify([companyId, id ?? null]);
  const error = requestError?.key === requestKey ? requestError.message : "";
  const loading = settledRequestKey !== requestKey;

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void getSalesDataSource()
      .then((source) => source.get(companyId, id, controller.signal))
      .then((result) => {
        if (!controller.signal.aborted) setDocument(result);
      })
      .catch((caught) => {
        if (!controller.signal.aborted)
          setRequestError({ key: requestKey, message: errorText(caught) });
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledRequestKey(requestKey);
      });
    return () => controller.abort();
  }, [companyId, id, requestKey]);

  if (loading)
    return (
      <div className="empty-state" role="status">
        Loading document…
      </div>
    );
  if (error)
    return (
      <div className="empty-state" role="alert">
        <h1>Document unavailable</h1>
        <p>{error}</p>
      </div>
    );
  if (!document)
    return (
      <div className="empty-state" role="alert">
        <h1>Document unavailable</h1>
        <p>404: The document was not found.</p>
      </div>
    );
  const totals = document.totals ?? {};
  const downloadable =
    document.status === "issued" && can("output.view", permissions);
  const canManage = can("sales.manage", permissions);
  const targets =
    document.status === "issued"
      ? allowedConversionTargets(document.document_type)
      : [];

  const download = async () => {
    if (!id) return;
    const source = await getSalesDataSource();
    const blob = await source.downloadPdf(companyId, id);
    const url = URL.createObjectURL(blob);
    const anchor = documentObjectUrlAnchor(url);
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="sales-page">
      <header className="page-header sales-header">
        <div>
          <p className="eyebrow">{documentTypeLabel(document.document_type)}</p>
          <h1 tabIndex={-1}>
            {document.document_number ?? document.number ?? "Draft"}
          </h1>
        </div>
        <div className="sales-actions">
          {downloadable ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => void download()}
            >
              Download PDF
            </button>
          ) : null}
          {canManage && document.status === "draft" ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() => navigate(`/sales/documents/${document.id}/edit`)}
            >
              Edit draft
            </button>
          ) : null}
        </div>
      </header>
      <div className="sales-detail-grid">
        <div className="panel">
          <StatusChip status={document.status} />
          <dl className="sales-facts">
            <dt>Party</dt>
            <dd>{document.party?.display_name ?? document.party_id}</dd>
            <dt>Document date</dt>
            <dd>{document.document_date}</dd>
            <dt>Due date</dt>
            <dd>{document.due_date ?? "—"}</dd>
            <dt>Place of supply</dt>
            <dd>{document.place_of_supply ?? "—"}</dd>
            <dt>Supply category</dt>
            <dd>{document.supply_category ?? "domestic"}</dd>
            <dt>Financial year</dt>
            <dd>{document.financial_year_id ?? "—"}</dd>
          </dl>
        </div>
        {targets.length > 0 && canManage ? (
          <div className="panel">
            <h2>Convert to</h2>
            {targets.map((target) => (
              <button
                key={target}
                type="button"
                className="secondary-button"
                onClick={() =>
                  navigate(
                    `/sales/documents/${document.id}/convert?type=${target}`,
                  )
                }
              >
                {documentTypeLabel(target)}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="panel sales-lines-panel">
        <h2>Lines</h2>
        <div className="table-scroll">
          <table className="sales-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>HSN/SAC</th>
                <th>Quantity</th>
                <th>Unit price</th>
                <th>Discount</th>
                <th className="number-cell">Taxable value</th>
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
                    {line.variant?.name ??
                      line.description ??
                      line.variant_id ??
                      "Line"}
                  </td>
                  <td>{line.hsn_sac_code ?? "—"}</td>
                  <td>
                    {line.quantity ?? "—"} {line.unit ?? ""}
                  </td>
                  <td className="number-cell">{line.unit_price ?? "—"}</td>
                  <td className="number-cell">
                    {line.discount_percent ?? "0.00"}%
                  </td>
                  <td className="number-cell">{line.taxable_value ?? "—"}</td>
                  <td className="number-cell">{line.cgst_amount ?? "—"}</td>
                  <td className="number-cell">{line.sgst_amount ?? "—"}</td>
                  <td className="number-cell">{line.igst_amount ?? "—"}</td>
                  <td className="number-cell">{line.cess_amount ?? "—"}</td>
                  <td className="number-cell">
                    {line.line_total ?? line.total ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <aside className="panel sales-totals">
        <h2>Totals</h2>
        {Object.entries(totals)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => (
            <div key={key}>
              <span>{key.replaceAll("_", " ")}</span>
              <strong>
                {typeof value === "string"
                  ? formatIndianRupees(value)
                  : String(value)}
              </strong>
            </div>
          ))}
      </aside>
      <p className="field-hint">Amounts are calculated by the server.</p>
      {document.reference ? (
        <p>
          <strong>Reference:</strong> {document.reference}
        </p>
      ) : null}
      {document.notes ? (
        <p>
          <strong>Notes:</strong> {document.notes}
        </p>
      ) : null}
    </section>
  );
}

function documentObjectUrlAnchor(url: string): HTMLAnchorElement {
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = "sales-document.pdf";
  return anchor;
}

export function SalesBuilderPage({ permissions, companyId }: Props) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const fixedType = (searchParams.get("type") ??
    "sales_invoice") as SalesDocument["document_type"];
  const [documentType] = useState<SalesDocument["document_type"]>(fixedType);
  const [documentDate, setDocumentDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [dueDate, setDueDate] = useState("");
  const [partyId, setPartyId] = useState("");
  const [parties, setParties] = useState<Party[]>([]);
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [supplyCategory, setSupplyCategory] = useState<
    "domestic" | "export" | "sez"
  >("domestic");
  const [warehouseId, setWarehouseId] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [financialYearId, setFinancialYearId] = useState("");
  const [years, setYears] = useState<Array<{ id: string; name?: string }>>([]);
  const [warehouses, setWarehouses] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [productCatalog, setProductCatalog] = useState<{
    companyId: string;
    products: Product[];
  }>({ companyId: "", products: [] });
  const products =
    productCatalog.companyId === companyId
      ? productCatalog.products
      : noProducts;
  const [variantCache, setVariantCache] = useState<{
    companyId: string;
    products: Record<string, SalesVariant[]>;
  }>({ companyId: "", products: {} });
  const variantsByProduct =
    variantCache.companyId === companyId ? variantCache.products : noVariants;
  const [lines, setLines] = useState<LineDraft[]>([{ ...emptyLine }]);
  const [savedDocument, setSavedDocument] = useState<SalesDocument | null>(
    null,
  );
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [createAction, setCreateAction] = useState<{
    signature: string;
    key: string;
  } | null>(null);
  const [readOnly, setReadOnly] = useState(false);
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
        tax_rate_id: variant.tax_rate_id ?? product.tax_rate_id,
      }));
    },
  );

  useEffect(() => {
    const controller = new AbortController();
    void getSalesDataSource()
      .then(async (source) => {
        const [openYears, warehouseRows] = await Promise.all([
          source.listOpenFinancialYears(companyId, controller.signal),
          source.listWarehouses(companyId, controller.signal),
        ]);
        if (!controller.signal.aborted) {
          setYears(openYears);
          setWarehouses(warehouseRows);
          if (openYears[0]) setFinancialYearId(openYears[0].id);
          if (warehouseRows[0]) setWarehouseId(warehouseRows[0].id);
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
      });
    return () => controller.abort();
  }, [companyId]);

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
        if (!controller.signal.aborted)
          setParties(
            result.data.filter(
              (party) => party.type === "customer" || party.type === "both",
            ),
          );
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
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
        if (row.status !== "draft") {
          setReadOnly(true);
          return;
        }
        setSavedDocument(row);
        setDocumentDate(row.document_date);
        setDueDate(row.due_date ?? "");
        setPartyId(row.party_id);
        setPlaceOfSupply(row.place_of_supply ?? "");
        setSupplyCategory(row.supply_category ?? "domestic");
        setWarehouseId(row.warehouse_id ?? "");
        setReference(row.reference ?? "");
        setNotes(row.notes ?? "");
        setFinancialYearId(row.financial_year_id ?? "");
        setLines(
          (row.lines ?? []).map((line) => ({
            product_id: line.product_id ?? line.variant?.product_id ?? "",
            variant_id: line.variant_id ?? "",
            description: line.description ?? "",
            quantity: line.quantity ?? "1.000",
            unit_price: line.unit_price ?? "0.00",
            discount_percent: line.discount_percent ?? "0.00",
            tax_rate_id: "",
            cess_rate_id: "",
          })),
        );
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(errorText(caught));
      });
    return () => controller.abort();
  }, [companyId, id]);

  useEffect(() => {
    const controller = new AbortController();
    void getProductDataSource()
      .then(async (source) => {
        const allProducts: Product[] = [];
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
  }, [companyId]);

  useEffect(() => {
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
  }, [companyId, selectedProducts, variantsByProduct]);

  if (!can("sales.manage", permissions))
    return (
      <div className="notice-box" role="alert">
        You do not have access to create or edit sales documents.
      </div>
    );

  const updateLine = (index: number, patch: Partial<LineDraft>) => {
    setLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    );
    setStale(Boolean(savedDocument));
  };

  const estimate = estimateLines(
    lines.map((line) => ({
      variant_id: line.variant_id,
      quantity: line.quantity,
      unit_price: line.unit_price,
      discount_percent: line.discount_percent,
    })),
  );
  const hasTracked = variants.some((variant) =>
    lineVariantTracked(lines, variant),
  );
  const payload = (): SalesCreateInput => ({
    financial_year_id: financialYearId,
    document_type: documentType,
    document_date: documentDate,
    due_date: dueDate || undefined,
    party_id: partyId,
    place_of_supply: placeOfSupply,
    supply_category: supplyCategory,
    warehouse_id: warehouseId || undefined,
    reference: reference || undefined,
    notes: notes || undefined,
    lines: lines.map((line) => ({
      variant_id: line.variant_id,
      quantity: line.quantity,
      unit_price: line.unit_price,
      description: line.description || undefined,
      discount_percent: line.discount_percent,
      tax_rate_id: line.tax_rate_id || undefined,
      cess_rate_id: line.cess_rate_id || undefined,
    })),
  });

  const saveDraft = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setFieldErrors({});
    if (lines.length > 100) {
      setFieldErrors({ lines: "A document can contain at most 100 lines." });
      setBusy(false);
      return;
    }
    if (hasTracked) {
      setError(
        "Batch- or serial-tracked variants are not supported in the builder.",
      );
      setBusy(false);
      return;
    }
    try {
      const source = await getSalesDataSource();
      if (id) {
        const result = await source.update(companyId, id, payload());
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
        navigate(`/sales/documents/${result.id}/edit`, { replace: true });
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

  const issue = async () => {
    if (!id || busy) return;
    if (
      !window.confirm(
        "Issuing assigns a document number on the server, posts accounting entries and locks the document. Corrections use credit notes.",
      )
    )
      return;
    setBusy(true);
    try {
      const source = await getSalesDataSource();
      await source.issue(companyId, id);
      navigate(`/sales/documents/${id}`);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteDraft = async () => {
    if (!id || busy) return;
    if (!window.confirm("Delete this draft?")) return;
    setBusy(true);
    try {
      await (await getSalesDataSource()).deleteDraft(companyId, id);
      navigate("/sales/documents");
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const needsWarehouse = variants.some(
    (variant) =>
      (documentType === "sales_invoice" || documentType === "sales_return") &&
      (variant.product_type ?? variant.type) === "product" &&
      lines.some((line) => line.variant_id === variant.id),
  );

  if (readOnly) {
    return (
      <section className="sales-page">
        <div className="notice-box" role="status">
          This document is not a draft. Issued and cancelled documents are
          read-only.
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={() => navigate(`/sales/documents/${id}`)}
        >
          View document
        </button>
      </section>
    );
  }

  return (
    <section className="sales-page sales-builder">
      <header className="page-header sales-header">
        <div>
          <p className="eyebrow">Sales</p>
          <h1 tabIndex={-1}>
            New {documentTypeLabel(documentType).toLowerCase()}
          </h1>
        </div>
      </header>
      <MockModeBanner />
      {error ? (
        <div className="error-summary" role="alert" tabIndex={-1}>
          <strong>Could not save</strong>
          <p>{error}</p>
        </div>
      ) : null}
      {years.length === 0 ? (
        <div className="notice-box" role="alert">
          No OPEN financial year is available. Create or open a financial year
          before saving.
        </div>
      ) : null}
      {hasTracked ? (
        <div className="notice-box" role="alert">
          Batch- or serial-tracked variants are not supported in the builder.
        </div>
      ) : null}
      <form onSubmit={handleSubmit}>
        <div className="panel sales-form-panel">
          <div className="sales-form-grid">
            <label>
              <span>Document type</span>
              <input value={documentTypeLabel(documentType)} readOnly />
            </label>
            <label>
              <span>Financial year</span>
              <select
                value={financialYearId}
                onChange={(event) => {
                  setFinancialYearId(event.target.value);
                  setStale(Boolean(savedDocument));
                }}
                required
              >
                {years.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name ?? year.id}
                  </option>
                ))}
              </select>
              {fieldErrors.financial_year_id ? (
                <small className="field-error">
                  {fieldErrors.financial_year_id}
                </small>
              ) : null}
            </label>
            <label>
              <span>Party</span>
              <select
                value={partyId}
                onChange={(event) => {
                  const selected = parties.find(
                    (party) => party.id === event.target.value,
                  );
                  setPartyId(event.target.value);
                  if (selected?.state_code)
                    setPlaceOfSupply(selected.state_code);
                  setStale(Boolean(savedDocument));
                }}
                required
              >
                <option value="">Select customer</option>
                {parties.map((party) => (
                  <option key={party.id} value={party.id}>
                    {party.display_name}
                  </option>
                ))}
              </select>
              <small className="field-hint">
                Customer or customer/vendor party.
              </small>
              {fieldErrors.party_id ? (
                <small className="field-error">{fieldErrors.party_id}</small>
              ) : null}
            </label>
            <label>
              <span>Document date</span>
              <input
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
            <label>
              <span>Due date</span>
              <input
                type="date"
                min={documentDate}
                value={dueDate}
                onChange={(event) => {
                  setDueDate(event.target.value);
                  setStale(Boolean(savedDocument));
                }}
              />
            </label>
            <label>
              <span>Place of supply</span>
              <input
                value={placeOfSupply}
                onChange={(event) => {
                  setPlaceOfSupply(event.target.value);
                  setStale(Boolean(savedDocument));
                }}
                placeholder="State code"
                required
              />
            </label>
            <label>
              <span>Supply category</span>
              <select
                value={supplyCategory}
                onChange={(event) => {
                  setSupplyCategory(
                    event.target.value as typeof supplyCategory,
                  );
                  setStale(Boolean(savedDocument));
                }}
              >
                <option value="domestic">Domestic</option>
                <option value="export">Export</option>
                <option value="sez">SEZ</option>
              </select>
            </label>
            {needsWarehouse ? (
              <label>
                <span>Warehouse</span>
                <select
                  value={warehouseId}
                  onChange={(event) => setWarehouseId(event.target.value)}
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
                  <small className="field-error">
                    {fieldErrors.warehouse_id}
                  </small>
                ) : null}
              </label>
            ) : null}
            <label>
              <span>Reference</span>
              <input
                value={reference}
                onChange={(event) => {
                  setReference(event.target.value);
                  setStale(Boolean(savedDocument));
                }}
              />
            </label>
            <label className="sales-notes">
              <span>Notes</span>
              <textarea
                value={notes}
                onChange={(event) => {
                  setNotes(event.target.value);
                  setStale(Boolean(savedDocument));
                }}
              />
            </label>
          </div>
        </div>
        <div className="panel sales-lines-editor">
          <div className="sales-lines-heading">
            <h2>Lines</h2>
            <button
              type="button"
              className="secondary-button"
              disabled={lines.length >= 100}
              onClick={() =>
                setLines((current) => [...current, { ...emptyLine }])
              }
            >
              Add line
            </button>
          </div>
          {lines.map((line, index) => {
            const productVariants = variants.filter(
              (variant) => variant.product_id === line.product_id,
            );
            const trackedLine = variants.some(
              (variant) =>
                line.variant_id === variant.id &&
                (variant.tracking_mode === "batch" ||
                  variant.tracking_mode === "serial"),
            );
            return (
              <fieldset
                className="sales-line-row"
                key={index}
                disabled={trackedLine}
              >
                <legend>Line {index + 1}</legend>
                {trackedLine ? (
                  <p role="status">Tracked line is read-only.</p>
                ) : null}
                <label>
                  <span>Product</span>
                  <select
                    value={line.product_id}
                    onChange={(event) => {
                      setError("");
                      updateLine(index, {
                        product_id: event.target.value,
                        variant_id: "",
                        tax_rate_id: "",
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
                <label>
                  <span>Variant</span>
                  <select
                    value={line.variant_id}
                    disabled={
                      !line.product_id || !variantsByProduct[line.product_id]
                    }
                    onChange={(event) => {
                      const selected = productVariants.find(
                        (variant) => variant.id === event.target.value,
                      );
                      if (
                        selected?.tracking_mode === "batch" ||
                        selected?.tracking_mode === "serial"
                      ) {
                        setError(
                          "Batch- or serial-tracked variants are not supported in the builder.",
                        );
                        return;
                      }
                      setError("");
                      updateLine(index, {
                        variant_id: event.target.value,
                        tax_rate_id: selected?.tax_rate_id ?? "",
                      });
                    }}
                  >
                    <option value="">Select variant</option>
                    {productVariants.map((variant) => (
                      <option key={variant.id} value={variant.id}>
                        {variant.name}
                        {variant.sku ? ` · ${variant.sku}` : ""}
                      </option>
                    ))}
                  </select>
                  {fieldErrors[`lines.${index}.variant_id`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}.variant_id`]}
                    </small>
                  ) : null}
                  {fieldErrors[`lines.${index}`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}`]}
                    </small>
                  ) : null}
                </label>
                <label>
                  <span>Description</span>
                  <input
                    value={line.description}
                    onChange={(event) =>
                      updateLine(index, { description: event.target.value })
                    }
                  />
                  {fieldErrors[`lines.${index}.description`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}.description`]}
                    </small>
                  ) : null}
                </label>
                <label>
                  <span>Quantity</span>
                  <input
                    inputMode="decimal"
                    value={line.quantity}
                    onChange={(event) =>
                      updateLine(index, { quantity: event.target.value })
                    }
                  />
                  {fieldErrors[`lines.${index}.quantity`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}.quantity`]}
                    </small>
                  ) : null}
                </label>
                <label>
                  <span>Unit price</span>
                  <input
                    inputMode="decimal"
                    value={line.unit_price}
                    onChange={(event) =>
                      updateLine(index, { unit_price: event.target.value })
                    }
                  />
                  {fieldErrors[`lines.${index}.unit_price`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}.unit_price`]}
                    </small>
                  ) : null}
                </label>
                <label>
                  <span>Discount %</span>
                  <input
                    inputMode="decimal"
                    value={line.discount_percent}
                    onChange={(event) =>
                      updateLine(index, {
                        discount_percent: event.target.value,
                      })
                    }
                  />
                  {fieldErrors[`lines.${index}.discount_percent`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}.discount_percent`]}
                    </small>
                  ) : null}
                </label>
                <label>
                  <span>Tax rate</span>
                  <input
                    value={line.tax_rate_id}
                    onChange={(event) =>
                      updateLine(index, { tax_rate_id: event.target.value })
                    }
                  />
                  {fieldErrors[`lines.${index}.tax_rate_id`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}.tax_rate_id`]}
                    </small>
                  ) : null}
                </label>
                <label>
                  <span>Cess rate</span>
                  <input
                    value={line.cess_rate_id}
                    onChange={(event) =>
                      updateLine(index, { cess_rate_id: event.target.value })
                    }
                  />
                  {fieldErrors[`lines.${index}.cess_rate_id`] ? (
                    <small className="field-error">
                      {fieldErrors[`lines.${index}.cess_rate_id`]}
                    </small>
                  ) : null}
                </label>
                <div className="sales-line-actions">
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={lines.length === 1}
                    onClick={() =>
                      setLines((current) =>
                        current.filter((_, lineIndex) => lineIndex !== index),
                      )
                    }
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={lines.length >= 100}
                    onClick={() =>
                      setLines((current) => [
                        ...current.slice(0, index + 1),
                        { ...line },
                        ...current.slice(index + 1),
                      ])
                    }
                  >
                    Duplicate
                  </button>
                </div>
              </fieldset>
            );
          })}
          {fieldErrors.lines ? (
            <p className="field-error" role="alert">
              {fieldErrors.lines}
            </p>
          ) : null}
        </div>
        <aside className="panel sales-totals">
          <h2>
            {savedDocument ? "Calculated by the server" : "Estimate before tax"}
          </h2>
          {savedDocument ? null : (
            <p>Final amounts are calculated by the server when you save.</p>
          )}
          <div>
            <span>Subtotal</span>
            <strong>
              {formatIndianRupees(
                savedDocument
                  ? (savedDocument.totals?.subtotal ?? "0.00")
                  : estimate.subtotal,
              )}
            </strong>
          </div>
          <div>
            <span>Discount</span>
            <strong>
              {formatIndianRupees(
                savedDocument
                  ? (savedDocument.totals?.discount_total ?? "0.00")
                  : estimate.discount_total,
              )}
            </strong>
          </div>
          <div>
            <span>Taxable value</span>
            <strong>
              {formatIndianRupees(
                savedDocument
                  ? (savedDocument.totals?.taxable_value ?? "0.00")
                  : estimate.taxable_value,
              )}
            </strong>
          </div>
          {stale ? (
            <p role="status" className="field-error">
              Out of date. Save to recalculate.
            </p>
          ) : null}
        </aside>
        <div className="sales-sticky-bar">
          <button
            type="button"
            className="secondary-button"
            onClick={() => navigate("/sales/documents")}
          >
            Cancel
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => void saveDraft()}
          >
            {savedDocument ? "Save changes" : "Save draft"}
          </button>
          {savedDocument ? (
            <>
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => void issue()}
              >
                Issue
              </button>
              {savedDocument.status === "draft" ? (
                <button
                  type="button"
                  className="danger-button"
                  disabled={busy}
                  onClick={() => void deleteDraft()}
                >
                  Delete draft
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </form>
    </section>
  );
}

function lineVariantTracked(
  lines: LineDraft[],
  variant: SalesVariant,
): boolean {
  return (
    lines.some((line) => line.variant_id === variant.id) &&
    (variant.tracking_mode === "batch" || variant.tracking_mode === "serial")
  );
}
