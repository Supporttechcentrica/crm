import { useEffect, useState, type FormEvent } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import { hsnSacCodes, productFixtures, taxRates, units } from "./fixtures";
import type { Variant } from "./types";
import "./masters.css";

type Props = { permissions: Permission[] };

function labelUnit(id: string) {
  return units.find((unit) => unit.id === id)?.name ?? `Unknown (ID ${id})`;
}
function labelCode(id: string) {
  return (
    hsnSacCodes.find((code) => code.id === id)?.code ?? `Unknown (ID ${id})`
  );
}
function labelTax(id: string | null) {
  if (!id) return "—";
  return taxRates.find((rate) => rate.id === id)?.name ?? `Unknown (ID ${id})`;
}

export function ItemListPage({ permissions }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const perPage = Number(searchParams.get("per_page") ?? 25);
  const type = searchParams.get("type") ?? "all";
  const status = searchParams.get("status") ?? "all";
  const manage = can("product.manage", permissions);
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const filtered = productFixtures.filter((item) => {
    if (
      debounced.length >= 2 &&
      !item.name.toLowerCase().startsWith(debounced.toLowerCase()) &&
      !item.sku.toLowerCase().startsWith(debounced.toLowerCase())
    )
      return false;
    if (type !== "all" && item.type !== type) return false;
    if (status !== "all" && item.is_active !== (status === "active"))
      return false;
    return true;
  });
  const lastPage = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, lastPage);
  const rows = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
  };

  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Masters</p>
          <h1 tabIndex={-1}>Items</h1>
        </div>
        {manage ? (
          <button
            type="button"
            className="primary-button"
            onClick={() => navigate("/masters/items/new")}
          >
            New item
          </button>
        ) : null}
      </header>
      <div className="filter-bar">
        <label>
          <span>Search by name or SKU</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Enter at least 2 characters"
          />
        </label>
        <label>
          <span>Type</span>
          <select
            value={type}
            onChange={(event) => setFilter("type", event.target.value)}
          >
            <option value="all">All types</option>
            <option value="product">Product</option>
            <option value="service">Service</option>
          </select>
        </label>
        <label>
          <span>Status</span>
          <select
            value={status}
            onChange={(event) => setFilter("status", event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <label>
          <span>Per page</span>
          <select
            value={perPage}
            onChange={(event) => setFilter("per_page", event.target.value)}
          >
            {[25, 50, 100].map((count) => (
              <option key={count}>{count}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="panel masters-table-panel">
        <div className="table-scroll">
          <table className="masters-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>SKU</th>
                <th>Type</th>
                <th>Unit</th>
                <th>HSN/SAC</th>
                <th>Tax rate</th>
                <th>Variants</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link to={`/masters/items/${item.id}`}>{item.name}</Link>
                  </td>
                  <td className="mono">{item.sku}</td>
                  <td>{item.type === "product" ? "Product" : "Service"}</td>
                  <td>{labelUnit(item.unit_id)}</td>
                  <td className="mono">{labelCode(item.hsn_sac_code_id)}</td>
                  <td>{labelTax(item.tax_rate_id)}</td>
                  <td>{item.variants_count}</td>
                  <td>
                    <span
                      className={`master-status ${item.is_active ? "is-active" : "is-archived"}`}
                    >
                      {item.is_active ? "Active" : "Archived"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <nav className="pagination" aria-label="Item pagination">
          <p>
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * perPage + 1}-
            {Math.min(safePage * perPage, filtered.length)} of {filtered.length}
          </p>
          <button
            type="button"
            className="secondary-button"
            disabled={safePage === 1}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous
          </button>
          <span>
            Page {safePage} of {lastPage}
          </span>
          <button
            type="button"
            className="secondary-button"
            disabled={safePage === lastPage}
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </button>
        </nav>
      </div>
    </section>
  );
}

export function ItemFormPage({ permissions }: Props) {
  const navigate = useNavigate();
  const { id } = useParams();
  const existing = productFixtures.find((item) => item.id === id);
  const manage = can("product.manage", permissions);
  const [type, setType] = useState<"product" | "service">(
    existing?.type ?? "product",
  );
  const [name, setName] = useState(existing?.name ?? "");
  const [sku, setSku] = useState(existing?.sku ?? "");
  const [unitId, setUnitId] = useState(existing?.unit_id ?? units[0]?.id ?? "");
  const [codeId, setCodeId] = useState(existing?.hsn_sac_code_id ?? "");
  const [variants, setVariants] = useState<Variant[]>([
    {
      id: "variant-1",
      name: "Default",
      sku: "",
      barcode: "",
      attributes: {},
      is_default: true,
      is_active: true,
    },
  ]);
  const [busy, setBusy] = useState(false);
  if (!manage)
    return (
      <div className="notice-box" role="alert">
        This page is read-only because you do not have product.manage.
      </div>
    );
  const codes = hsnSacCodes.filter(
    (code) => code.type === (type === "product" ? "hsn" : "sac"),
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      navigate("/masters/items");
    }, 300);
  };
  return (
    <section className="masters-page">
      <header className="page-header">
        <p className="eyebrow">Masters</p>
        <h1 tabIndex={-1}>{id ? "Edit item" : "New item"}</h1>
      </header>
      {units.length === 0 || codes.length === 0 ? (
        <div className="notice-box">
          Reference data is missing. Link to Reference data is available to
          master administrators.
        </div>
      ) : null}
      <form className="panel master-form" onSubmit={submit}>
        <div className="form-grid">
          <label>
            <span>Type</span>
            <select
              value={type}
              onChange={(event) => {
                setType(event.target.value as "product" | "service");
                setCodeId("");
              }}
            >
              <option value="product">Product</option>
              <option value="service">Service</option>
            </select>
          </label>
          <label>
            <span>Name *</span>
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span>SKU *</span>
            <input
              required
              className="mono"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
            />
          </label>
          <label>
            <span>Unit *</span>
            <select
              value={unitId}
              onChange={(event) => setUnitId(event.target.value)}
            >
              {units.map((unit) => (
                <option value={unit.id} key={unit.id}>
                  {unit.name} ({unit.code})
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{type === "product" ? "HSN code *" : "SAC code *"}</span>
            <select
              required
              value={codeId}
              onChange={(event) => setCodeId(event.target.value)}
            >
              <option value="">
                Select {type === "product" ? "HSN" : "SAC"} code
              </option>
              {codes.map((code) => (
                <option value={code.id} key={code.id}>
                  {code.code} - {code.description}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Tax rate</span>
            <select defaultValue={existing?.tax_rate_id ?? ""}>
              <option value="">No tax rate</option>
              {taxRates.map((rate) => (
                <option value={rate.id} key={rate.id}>
                  {rate.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="variant-editor">
          <legend>Variants</legend>
          {variants.map((variant, index) => (
            <div className="variant-row" key={variant.id}>
              <label>
                <span>Name</span>
                <input
                  value={variant.name}
                  onChange={(event) =>
                    setVariants((current) =>
                      current.map((item, row) =>
                        row === index
                          ? { ...item, name: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                <span>SKU</span>
                <input
                  className="mono"
                  value={variant.sku ?? ""}
                  onChange={(event) =>
                    setVariants((current) =>
                      current.map((item, row) =>
                        row === index
                          ? { ...item, sku: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                <span>Barcode</span>
                <input
                  className="mono"
                  value={variant.barcode ?? ""}
                  onChange={(event) =>
                    setVariants((current) =>
                      current.map((item, row) =>
                        row === index
                          ? { ...item, barcode: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label className="checkbox-label">
                <input
                  type="radio"
                  name="default-variant"
                  checked={variant.is_default}
                  onChange={() =>
                    setVariants((current) =>
                      current.map((item, row) => ({
                        ...item,
                        is_default: row === index,
                      })),
                    )
                  }
                />
                <span>Default</span>
              </label>
            </div>
          ))}
        </fieldset>
        <div className="form-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => navigate(-1)}
          >
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? "Saving…" : "Save item"}
          </button>
        </div>
      </form>
    </section>
  );
}

export function ItemDetailPage({ permissions }: Props) {
  const { id } = useParams();
  const item = productFixtures.find((entry) => entry.id === id);
  const [variants, setVariants] = useState<Variant[]>([
    {
      id: "variant-1",
      name: "Default",
      sku: item?.sku ?? null,
      barcode: null,
      attributes: {},
      is_default: true,
      is_active: true,
    },
  ]);
  if (!item)
    return (
      <section className="empty-state">
        <h1 tabIndex={-1}>Item not found</h1>
        <p>The requested item does not exist.</p>
      </section>
    );
  const manage = can("product.manage", permissions);
  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Item</p>
          <h1 tabIndex={-1}>{item.name}</h1>
        </div>
        {manage ? (
          <Link
            className="primary-button"
            to={`/masters/items/${item.id}/edit`}
          >
            Edit
          </Link>
        ) : null}
      </header>
      <div className="panel">
        <h2>Variants</h2>
        <table className="masters-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>SKU</th>
              <th>Barcode</th>
              <th>Default</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {variants.map((variant) => (
              <tr key={variant.id}>
                <td>{variant.name}</td>
                <td className="mono">{variant.sku ?? "—"}</td>
                <td className="mono">{variant.barcode ?? "—"}</td>
                <td>{variant.is_default ? "Default" : "—"}</td>
                <td>{variant.is_active ? "Active" : "Archived"}</td>
                <td>
                  {manage ? (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={variant.is_default}
                      title={
                        variant.is_default
                          ? "Select another default before archiving"
                          : undefined
                      }
                      onClick={() =>
                        setVariants((current) =>
                          current.map((entry) =>
                            entry.id === variant.id
                              ? { ...entry, is_active: false }
                              : entry,
                          ),
                        )
                      }
                    >
                      Archive
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ReferenceDataPage({ permissions }: Props) {
  const [tab, setTab] = useState<"units" | "hsn" | "tax">("units");
  const manage = can("master.manage", permissions);
  const rows =
    tab === "units"
      ? units.map((unit) => [
          unit.code,
          unit.name,
          unit.symbol ?? "—",
          unit.is_active ? "Active" : "Archived",
        ])
      : tab === "hsn"
        ? hsnSacCodes.map((code) => [
            code.code,
            code.type.toUpperCase(),
            code.description ?? "—",
            code.is_active ? "Active" : "Archived",
          ])
        : taxRates.map((rate) => [
            rate.name,
            rate.type.toUpperCase(),
            rate.rate,
            rate.is_active ? "Active" : "Archived",
          ]);
  return (
    <section className="masters-page">
      <header className="page-header">
        <p className="eyebrow">Masters</p>
        <h1 tabIndex={-1}>Reference data</h1>
      </header>
      <div className="detail-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "units"}
          onClick={() => setTab("units")}
        >
          Units
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "hsn"}
          onClick={() => setTab("hsn")}
        >
          HSN/SAC
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tax"}
          onClick={() => setTab("tax")}
        >
          Tax rates
        </button>
      </div>
      <div className="panel">
        <table className="masters-table">
          <thead>
            <tr>
              {(tab === "units"
                ? ["Code", "Name", "Symbol", "Status"]
                : tab === "hsn"
                  ? ["Code", "Type", "Description", "Status"]
                  : ["Name", "Type", "Rate", "Status"]
              ).map((heading) => (
                <th key={heading}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell) => (
                  <td key={cell}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {manage ? (
          <div className="form-actions">
            <button type="button" className="primary-button" disabled>
              Create{" "}
              {tab === "units" ? "unit" : tab === "hsn" ? "code" : "tax rate"}
            </button>
          </div>
        ) : (
          <p className="field-hint">
            Read-only mode. master.manage is required to add or change reference
            data.
          </p>
        )}
      </div>
    </section>
  );
}
