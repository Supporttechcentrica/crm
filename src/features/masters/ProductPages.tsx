import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
import {
  productInputSchema,
  productVariantInputSchema,
} from "../../shared/api/masterSchemas.mjs";
import { can, type Permission } from "../../shared/permissions";
import {
  getProductDataSource,
  type Product,
  type ProductInput,
  type ProductListItem,
  type ProductVariant,
} from "./productDataSource";
import {
  getReferenceDataSource,
  type HsnSacCode,
  type ReferencePage,
  type ReferenceUnit,
  type TaxRate,
} from "./referenceDataSource";
import { MockModeBanner } from "./MockModeBanner";
import "./masters.css";

type Props = { permissions: Permission[]; companyId: string };
type ProductType = "product" | "service";
type TrackingMode = "none" | "batch" | "serial";
type References = {
  units: ReferenceUnit[];
  codes: HsnSacCode[];
  rates: TaxRate[];
};
type DraftVariant = {
  name: string;
  sku: string;
  barcode: string;
  attributes: string;
  is_default: boolean;
};
type ProductFormState = {
  type: ProductType;
  name: string;
  sku: string;
  unit_id: string;
  hsn_sac_code_id: string;
  tax_rate_id: string;
  description: string;
  tracking_mode: TrackingMode;
};
type VariantFormState = {
  name: string;
  sku: string;
  barcode: string;
  attributes: string;
  is_default: boolean;
};

const perPage = 100;
const emptyForm: ProductFormState = {
  type: "product",
  name: "",
  sku: "",
  unit_id: "",
  hsn_sac_code_id: "",
  tax_rate_id: "",
  description: "",
  tracking_mode: "none",
};
const emptyVariant: VariantFormState = {
  name: "",
  sku: "",
  barcode: "",
  attributes: "",
  is_default: false,
};

async function loadReferences(
  companyId: string,
  signal?: AbortSignal,
): Promise<References> {
  const source = await getReferenceDataSource();
  const loadAll = async <T,>(
    load: (params: {
      page: number;
      per_page: number;
    }) => Promise<ReferencePage<T>>,
  ): Promise<T[]> => {
    const first = await load({ page: 1, per_page: perPage });
    const rows = [...first.data];
    for (let page = 2; page <= first.last_page; page += 1) {
      const next = await load({ page, per_page: perPage });
      rows.push(...next.data);
    }
    return rows;
  };
  const [units, codes, rates] = await Promise.all([
    loadAll((params) => source.listUnits(companyId, params, signal)),
    loadAll((params) => source.listHsnSacCodes(companyId, params, signal)),
    loadAll((params) => source.listTaxRates(companyId, params, signal)),
  ]);
  return {
    units,
    codes,
    rates,
  };
}

function message(error: unknown): string {
  if (error instanceof ApiError) {
    return error.requestId
      ? `${error.message} Request ID: ${error.requestId}`
      : error.message;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

function errorsByField(error: unknown): Record<string, string> {
  if (error instanceof ApiError) {
    return Object.fromEntries(
      Object.entries(error.errors).map(([field, messages]) => [
        field,
        messages[0] ?? "The value is invalid.",
      ]),
    );
  }
  return {};
}

function nestedFieldError(
  errors: Record<string, string>,
  field: string,
  index?: number,
): string {
  const exact = index === undefined ? field : `variants.${index}.${field}`;
  if (errors[exact]) return errors[exact];
  return (
    Object.entries(errors).find(([key]) => key.endsWith(`.${field}`))?.[1] ?? ""
  );
}

function referenceName<T extends { id: string }>(
  values: T[],
  id: string,
  format: (value: T) => string,
): string {
  const found = values.find((value) => value.id === id);
  return found ? format(found) : `Unknown (ID ${id})`;
}

function productValues(product: Product): ProductFormState {
  return {
    type: product.type,
    name: product.name,
    sku: product.sku,
    unit_id: product.unit_id,
    hsn_sac_code_id: product.hsn_sac_code_id,
    tax_rate_id: product.tax_rate_id ?? "",
    description: product.description ?? "",
    tracking_mode: product.tracking_mode ?? "none",
  };
}

function attributesText(attributes: Record<string, string>): string {
  return Object.entries(attributes)
    .map(([key, value]) => `${key}=${value}`)
    .join(", ");
}

function parseAttributes(value: string): Record<string, string> {
  const attributes: Array<[string, string]> = [];
  const keys = new Set<string>();
  if (!value.trim()) return {};
  for (const pair of value.split(",")) {
    const separator = pair.indexOf("=");
    const key = pair.slice(0, separator).trim();
    const attributeValue = pair.slice(separator + 1).trim();
    if (separator <= 0 || !key || !attributeValue || keys.has(key)) {
      throw new Error(
        "Attributes must be unique key=value pairs separated by commas.",
      );
    }
    keys.add(key);
    attributes.push([key, attributeValue]);
  }
  return Object.fromEntries(attributes);
}

function statusClass(active: boolean): string {
  return `master-status ${active ? "is-active" : "is-archived"}`;
}

export function ProductListPage({ permissions, companyId }: Props) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ProductListItem[]>([]);
  const [references, setReferences] = useState<References | null>(null);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorKey, setErrorKey] = useState("");
  const [reload, setReload] = useState(0);
  const [contextKey, setContextKey] = useState("");
  const rawType = searchParams.get("type");
  const type: "all" | ProductType =
    rawType === "product" || rawType === "service" ? rawType : "all";
  const rawStatus = searchParams.get("status");
  const status =
    rawStatus === "active" || rawStatus === "archived" ? rawStatus : "all";
  const manage = can("product.manage", permissions);
  const currentKey = `${companyId}:${debounced}:${type}:${status}:${page}`;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      getProductDataSource(),
      loadReferences(companyId, controller.signal),
    ])
      .then(async ([source, loadedReferences]) => {
        const result = await source.list(
          companyId,
          {
            q: debounced.length >= 2 ? debounced : undefined,
            type: type === "all" ? undefined : (type as ProductType),
            is_active: status === "all" ? undefined : status === "active",
            per_page: 25,
            page,
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setReferences(loadedReferences);
          setRows(result.data);
          setLastPage(result.last_page);
          setTotal(result.total);
          setContextKey(currentKey);
          setErrorKey("");
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(message(caught));
          setErrorKey(currentKey);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, currentKey, debounced, page, reload, status, type]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
    setPage(1);
  };
  const isCurrent = contextKey === currentKey;
  const visibleRows = isCurrent ? rows : [];
  const visibleError = errorKey === currentKey ? error : "";
  const isLoading = loading || (!visibleError && !isCurrent);
  const missingReferenceData =
    references !== null &&
    (references.units.filter((unit) => unit.is_active).length === 0 ||
      references.codes.filter((code) => code.is_active !== false).length === 0);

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
        ) : (
          <span className="master-type-chip">Read-only</span>
        )}
      </header>
      <MockModeBanner />
      <div className="filter-bar" aria-label="Item filters">
        <label className="search-field">
          <span>Search by item name or SKU</span>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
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
      </div>
      {search.length === 1 ? (
        <p className="field-hint" role="status">
          Enter at least 2 characters to search.
        </p>
      ) : null}
      {manage && missingReferenceData ? (
        <div className="notice-box" role="status">
          <p>Active units and HSN/SAC codes are required to create items.</p>
          <Link to="/masters/reference-data">Set up reference data</Link>
        </div>
      ) : null}
      <div className="panel masters-table-panel">
        {isLoading ? (
          <div className="empty-state" role="status">
            Loading items…
          </div>
        ) : null}
        {!isLoading && visibleError ? (
          <div className="empty-state" role="alert">
            <h2>Items could not be loaded</h2>
            <p>{visibleError}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setLoading(true);
                setReload((count) => count + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : null}
        {!isLoading &&
        !visibleError &&
        isCurrent &&
        visibleRows.length === 0 ? (
          <div className="empty-state">
            <h2>No items found</h2>
            <p>
              {manage
                ? "Add an item or adjust the search and filters."
                : "Adjust the search and filters."}
            </p>
          </div>
        ) : null}
        {!isLoading && !visibleError && visibleRows.length > 0 && references ? (
          <>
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
                  {visibleRows.map((product) => (
                    <tr key={product.id}>
                      <td>
                        <Link to={`/masters/items/${product.id}`}>
                          {product.name}
                        </Link>
                      </td>
                      <td className="mono">{product.sku ?? "—"}</td>
                      <td>{product.type}</td>
                      <td>
                        {referenceName(
                          references.units,
                          product.unit_id,
                          (item) => item.name,
                        )}
                      </td>
                      <td>
                        {referenceName(
                          references.codes,
                          product.hsn_sac_code_id,
                          (item) => item.code,
                        )}
                      </td>
                      <td>
                        {product.tax_rate_id
                          ? referenceName(
                              references.rates,
                              product.tax_rate_id,
                              (item) => item.name,
                            )
                          : "—"}
                      </td>
                      <td>
                        {product.variants_count ??
                          product.variants?.length ??
                          0}
                      </td>
                      <td>
                        <span className={statusClass(product.is_active)}>
                          {product.is_active ? "Active" : "Archived"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <p>{total} items</p>
              <button
                type="button"
                className="secondary-button"
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Previous
              </button>
              <span>
                Page {page} of {lastPage}
              </span>
              <button
                type="button"
                className="secondary-button"
                disabled={page >= lastPage}
                onClick={() =>
                  setPage((value) => Math.min(lastPage, value + 1))
                }
              >
                Next
              </button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

export function ProductFormPage({ permissions, companyId }: Props) {
  const navigate = useNavigate();
  const { id } = useParams();
  const manage = can("product.manage", permissions);
  const [values, setValues] = useState<ProductFormState>({ ...emptyForm });
  const [variants, setVariants] = useState<DraftVariant[]>([]);
  const [references, setReferences] = useState<References | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [trackingModePresent, setTrackingModePresent] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  const [errorKey, setErrorKey] = useState("");
  const currentKey = `${companyId}:${id ?? "new"}`;

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      getProductDataSource(),
      loadReferences(companyId, controller.signal),
    ])
      .then(async ([source, loadedReferences]) => {
        const product = id
          ? await source.get(companyId, id, controller.signal)
          : null;
        if (controller.signal.aborted) return;
        setReferences(loadedReferences);
        if (product) {
          setValues(productValues(product));
          setTrackingModePresent(product.tracking_mode !== undefined);
        }
        setLoadedKey(currentKey);
        setErrorKey("");
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(message(caught));
          setErrorKey(currentKey);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, currentKey, id]);

  const eligibleCodes = useMemo(
    () =>
      references?.codes.filter((code) =>
        values.type === "product" ? code.type === "hsn" : code.type === "sac",
      ) ?? [],
    [references, values.type],
  );
  const activeUnits = references?.units.filter((unit) => unit.is_active) ?? [];
  const activeCodes = eligibleCodes.filter((code) => code.is_active !== false);
  const visibleError = errorKey === currentKey ? error : "";
  const isLoading = loading || (!visibleError && loadedKey !== currentKey);
  const referencesMissing =
    references !== null &&
    (activeUnits.length === 0 || activeCodes.length === 0);

  const updateType = (type: ProductType) => {
    setValues((current) => ({
      ...current,
      type,
      hsn_sac_code_id: "",
      tracking_mode: type === "service" ? "none" : current.tracking_mode,
    }));
    setErrors((current) => ({ ...current, hsn_sac_code_id: "" }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!manage || saving) return;
    setError("");
    setErrors({});
    let parsedAttributes: Record<string, string>[];
    try {
      parsedAttributes = variants.map((variant) =>
        parseAttributes(variant.attributes),
      );
    } catch (caught: unknown) {
      setErrors({ variants: message(caught) });
      return;
    }
    const input = {
      ...values,
      tax_rate_id: values.tax_rate_id || null,
      description: values.description || null,
      ...(id
        ? {}
        : {
            variants: variants.map((variant, index) => ({
              name: variant.name,
              sku: variant.sku || null,
              barcode: variant.barcode || null,
              attributes: parsedAttributes[index],
              is_default: variant.is_default,
              is_active: true,
            })),
          }),
    };
    const parsed = productInputSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [
            String(issue.path[0] ?? "form"),
            issue.message,
          ]),
        ),
      );
      return;
    }
    setSaving(true);
    try {
      const source = await getProductDataSource();
      const payload = { ...parsed.data } as ProductInput;
      if (id && !trackingModePresent) delete payload.tracking_mode;
      const product = id
        ? await source.update(companyId, id, payload)
        : await source.create(companyId, payload);
      navigate(`/masters/items/${product.id}`, { replace: true });
    } catch (caught: unknown) {
      setError(message(caught));
      setErrors(errorsByField(caught));
    } finally {
      setSaving(false);
    }
  };

  const addVariant = () => {
    setVariants((current) => [
      ...current,
      { ...emptyVariant, is_default: current.length === 0 },
    ]);
  };
  const updateDraft = (
    index: number,
    key: keyof DraftVariant,
    value: string | boolean,
  ) => {
    setVariants((current) =>
      current.map((variant, currentIndex) => {
        if (key === "is_default" && value === true) {
          return { ...variant, is_default: currentIndex === index };
        }
        return currentIndex === index ? { ...variant, [key]: value } : variant;
      }),
    );
  };

  if (!manage) {
    return (
      <div className="notice-box" role="alert">
        This item form is read-only without product.manage permission.
      </div>
    );
  }

  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Masters / Items</p>
          <h1 tabIndex={-1}>{id ? "Edit item" : "New item"}</h1>
        </div>
        <Link
          className="secondary-button"
          to={id ? `/masters/items/${id}` : "/masters/items"}
        >
          Cancel
        </Link>
      </header>
      <MockModeBanner />
      {isLoading ? (
        <div className="empty-state" role="status">
          Loading item form…
        </div>
      ) : null}
      {!isLoading && visibleError ? (
        <div className="empty-state" role="alert">
          <p>{visibleError}</p>
          <Link to="/masters/reference-data">Review reference data</Link>
        </div>
      ) : null}
      {!isLoading && !visibleError && referencesMissing ? (
        <div className="notice-box">
          <h2>Reference data is required</h2>
          <p>
            Configure an active unit and an active{" "}
            {values.type === "product" ? "HSN" : "SAC"} code before creating
            items.
          </p>
          <Link to="/masters/reference-data">Set up reference data</Link>
        </div>
      ) : null}
      {!isLoading && !visibleError && !referencesMissing && references ? (
        <form
          className="panel master-form item-form"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          {error && !visibleError ? <p role="alert">{error}</p> : null}
          <div className="form-grid">
            <label>
              Type
              <select
                value={values.type}
                onChange={(event) =>
                  updateType(event.target.value as ProductType)
                }
              >
                <option value="product">Product</option>
                <option value="service">Service</option>
              </select>
            </label>
            <label>
              Name
              <input
                value={values.name}
                onChange={(event) =>
                  setValues({ ...values, name: event.target.value })
                }
                aria-invalid={Boolean(errors.name)}
              />
              {errors.name ? <span role="alert">{errors.name}</span> : null}
            </label>
            <label>
              SKU
              <input
                value={values.sku}
                onChange={(event) =>
                  setValues({ ...values, sku: event.target.value })
                }
                aria-invalid={Boolean(errors.sku)}
              />
              {errors.sku ? <span role="alert">{errors.sku}</span> : null}
            </label>
            <label>
              Unit
              <select
                value={values.unit_id}
                onChange={(event) =>
                  setValues({ ...values, unit_id: event.target.value })
                }
              >
                <option value="">Select unit</option>
                {activeUnits.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name} ({unit.code})
                  </option>
                ))}
              </select>
              {errors.unit_id ? (
                <span role="alert">{errors.unit_id}</span>
              ) : null}
            </label>
            <label>
              HSN/SAC code
              <select
                value={values.hsn_sac_code_id}
                onChange={(event) =>
                  setValues({ ...values, hsn_sac_code_id: event.target.value })
                }
              >
                <option value="">
                  Select {values.type === "product" ? "HSN" : "SAC"}
                </option>
                {activeCodes.map((code) => (
                  <option key={code.id} value={code.id}>
                    {code.code} — {code.description ?? code.type.toUpperCase()}
                  </option>
                ))}
              </select>
              {errors.hsn_sac_code_id ? (
                <span role="alert">{errors.hsn_sac_code_id}</span>
              ) : null}
            </label>
            <label>
              Tax rate
              <select
                value={values.tax_rate_id}
                onChange={(event) =>
                  setValues({ ...values, tax_rate_id: event.target.value })
                }
              >
                <option value="">No tax rate</option>
                {references.rates
                  .filter((rate) => rate.is_active)
                  .map((rate) => (
                    <option key={rate.id} value={rate.id}>
                      {rate.name} ({rate.rate}%)
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Description
              <input
                value={values.description}
                onChange={(event) =>
                  setValues({ ...values, description: event.target.value })
                }
              />
            </label>
            <label>
              Tracking mode
              <select
                value={values.tracking_mode}
                disabled={Boolean(id) || values.type === "service"}
                onChange={(event) =>
                  setValues({
                    ...values,
                    tracking_mode: event.target.value as TrackingMode,
                  })
                }
              >
                <option value="none">None</option>
                <option value="batch">Batch</option>
                <option value="serial">Serial</option>
              </select>
              {id ? (
                <span className="field-hint">
                  Tracking mode is preserved while editing this item.
                </span>
              ) : null}
            </label>
          </div>
          {!id ? (
            <section className="variant-editor" aria-label="Item variants">
              <h2>Variants (optional)</h2>
              <p className="field-hint">
                If variants are added, exactly one must be the default.
              </p>
              {variants.map((variant, index) => (
                <fieldset className="variant-draft" key={index}>
                  <legend>Variant {index + 1}</legend>
                  <label>
                    Name
                    <input
                      value={variant.name}
                      onChange={(event) =>
                        updateDraft(index, "name", event.target.value)
                      }
                    />
                    {nestedFieldError(errors, "name", index) ? (
                      <span role="alert">
                        {nestedFieldError(errors, "name", index)}
                      </span>
                    ) : null}
                  </label>
                  <label>
                    SKU
                    <input
                      value={variant.sku}
                      onChange={(event) =>
                        updateDraft(index, "sku", event.target.value)
                      }
                    />
                    {nestedFieldError(errors, "sku", index) ? (
                      <span role="alert">
                        {nestedFieldError(errors, "sku", index)}
                      </span>
                    ) : null}
                  </label>
                  <label>
                    Barcode
                    <input
                      value={variant.barcode}
                      onChange={(event) =>
                        updateDraft(index, "barcode", event.target.value)
                      }
                    />
                    {nestedFieldError(errors, "barcode", index) ? (
                      <span role="alert">
                        {nestedFieldError(errors, "barcode", index)}
                      </span>
                    ) : null}
                  </label>
                  <label>
                    Attributes
                    <input
                      value={variant.attributes}
                      placeholder="size=A5, color=blue"
                      onChange={(event) =>
                        updateDraft(index, "attributes", event.target.value)
                      }
                    />
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="radio"
                      name="default-variant"
                      checked={variant.is_default}
                      onChange={() => updateDraft(index, "is_default", true)}
                    />
                    Default
                  </label>
                  <button
                    type="button"
                    className="inline-toggle"
                    onClick={() =>
                      setVariants((current) =>
                        current.filter(
                          (_, currentIndex) => currentIndex !== index,
                        ),
                      )
                    }
                  >
                    Remove variant
                  </button>
                </fieldset>
              ))}
              {errors.variants ? <p role="alert">{errors.variants}</p> : null}
              <button
                type="button"
                className="secondary-button"
                onClick={addVariant}
              >
                Add variant
              </button>
            </section>
          ) : null}
          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? "Saving…" : "Save item"}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

export function ProductDetailPage({ permissions, companyId }: Props) {
  const { id = "" } = useParams();
  const manage = can("product.manage", permissions);
  const [product, setProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [references, setReferences] = useState<References | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [confirm, setConfirm] = useState<"archive" | "restore" | null>(null);
  const [draft, setDraft] = useState<VariantFormState>({ ...emptyVariant });
  const [editingVariant, setEditingVariant] = useState<ProductVariant | null>(
    null,
  );
  const [variantError, setVariantError] = useState("");
  const [variantErrors, setVariantErrors] = useState<Record<string, string>>(
    {},
  );
  const [loadedKey, setLoadedKey] = useState("");
  const [errorKey, setErrorKey] = useState("");
  const currentKey = `${companyId}:${id}:${reload}`;

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      getProductDataSource(),
      loadReferences(companyId, controller.signal),
    ])
      .then(async ([source, loadedReferences]) => {
        const result = await source.get(companyId, id, controller.signal);
        const loadedVariants = result.variants
          ? result.variants
          : await source.listVariants(companyId, id, controller.signal);
        if (!controller.signal.aborted) {
          setProduct(result);
          setVariants(loadedVariants);
          setReferences(loadedReferences);
          setDraft({
            ...emptyVariant,
            is_default: !loadedVariants.some(
              (variant) => variant.is_active && variant.is_default,
            ),
          });
          setLoadedKey(currentKey);
          setErrorKey("");
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(message(caught));
          setErrorKey(currentKey);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, currentKey, id, reload]);

  const visibleError = errorKey === currentKey ? error : "";
  const isLoading = loading || (!visibleError && loadedKey !== currentKey);

  const performArchive = async () => {
    if (!product || !manage) return;
    try {
      const source = await getProductDataSource();
      if (confirm === "archive") await source.archive(companyId, product.id);
      else await source.restore(companyId, product.id);
      setConfirm(null);
      setReload((count) => count + 1);
    } catch (caught: unknown) {
      setError(message(caught));
      setErrorKey(currentKey);
      setConfirm(null);
    }
  };

  const saveVariant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!product || !manage) return;
    setVariantError("");
    setVariantErrors({});
    let attributes: Record<string, string>;
    try {
      attributes = parseAttributes(draft.attributes);
    } catch (caught: unknown) {
      setVariantError(message(caught));
      return;
    }
    if (
      !draft.is_default &&
      !variants.some(
        (variant) =>
          variant.is_active &&
          variant.is_default &&
          variant.id !== editingVariant?.id,
      )
    ) {
      setVariantError("Choose exactly one active default variant.");
      return;
    }
    const parsed = productVariantInputSchema.safeParse({
      name: draft.name,
      sku: draft.sku || null,
      barcode: draft.barcode || null,
      attributes,
      is_default: draft.is_default,
      is_active: editingVariant?.is_active ?? true,
    });
    if (!parsed.success) {
      setVariantError(
        parsed.error.issues[0]?.message ?? "The variant is invalid.",
      );
      return;
    }
    try {
      const source = await getProductDataSource();
      if (editingVariant) {
        await source.updateVariant(
          companyId,
          product.id,
          editingVariant.id,
          parsed.data,
        );
      } else {
        await source.createVariant(companyId, product.id, parsed.data);
      }
      setEditingVariant(null);
      setDraft({ ...emptyVariant });
      setReload((count) => count + 1);
    } catch (caught: unknown) {
      setVariantError(message(caught));
      setVariantErrors(errorsByField(caught));
    }
  };

  const editVariant = (variant: ProductVariant) => {
    setEditingVariant(variant);
    setDraft({
      name: variant.name,
      sku: variant.sku ?? "",
      barcode: variant.barcode ?? "",
      attributes: attributesText(variant.attributes),
      is_default: variant.is_default,
    });
    setVariantError("");
    setVariantErrors({});
  };

  const archiveVariant = async (variant: ProductVariant) => {
    if (!product || !manage || variant.is_default) return;
    try {
      const source = await getProductDataSource();
      if (variant.is_active) {
        await source.archiveVariant(companyId, product.id, variant.id);
      } else {
        await source.updateVariant(companyId, product.id, variant.id, {
          ...variant,
          is_active: true,
        });
      }
      setReload((count) => count + 1);
    } catch (caught: unknown) {
      setVariantError(message(caught));
    }
  };

  if (isLoading)
    return (
      <div className="empty-state" role="status">
        Loading item…
      </div>
    );
  if (visibleError || !product) {
    return (
      <div className="empty-state" role="alert">
        <h1>Item could not be loaded</h1>
        <p>{visibleError || "Item not found."}</p>
        <Link to="/masters/items">Back to items</Link>
      </div>
    );
  }
  const refs = references ?? { units: [], codes: [], rates: [] };

  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Masters / Items</p>
          <h1 tabIndex={-1}>{product.name}</h1>
          <p className="mono">{product.sku}</p>
        </div>
        <div className="form-actions">
          {manage ? (
            <Link
              className="secondary-button"
              to={`/masters/items/${product.id}/edit`}
            >
              Edit item
            </Link>
          ) : null}
          {manage ? (
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                setConfirm(product.is_active ? "archive" : "restore")
              }
            >
              {product.is_active ? "Archive item" : "Restore item"}
            </button>
          ) : null}
        </div>
      </header>
      <MockModeBanner />
      <div className="panel detail-grid">
        <dl>
          <dt>Type</dt>
          <dd>{product.type}</dd>
          <dt>Status</dt>
          <dd>{product.is_active ? "Active" : "Archived"}</dd>
          <dt>Unit</dt>
          <dd>
            {referenceName(
              refs.units,
              product.unit_id,
              (item) => `${item.name} (${item.code})`,
            )}
          </dd>
          <dt>HSN/SAC</dt>
          <dd>
            {referenceName(
              refs.codes,
              product.hsn_sac_code_id,
              (item) => `${item.code} (${item.type.toUpperCase()})`,
            )}
          </dd>
          <dt>Tax rate</dt>
          <dd>
            {product.tax_rate_id
              ? referenceName(
                  refs.rates,
                  product.tax_rate_id,
                  (item) => item.name,
                )
              : "—"}
          </dd>
          <dt>Tracking mode</dt>
          <dd>{product.tracking_mode ?? "none"}</dd>
          <dt>Description</dt>
          <dd>{product.description || "—"}</dd>
        </dl>
      </div>
      <section
        className="panel variant-panel"
        aria-labelledby="variants-heading"
      >
        <header className="masters-header">
          <div>
            <h2 id="variants-heading">Variants</h2>
            <p>Exactly one active variant is the default.</p>
          </div>
        </header>
        {variants.length === 0 ? (
          <p>No variants configured.</p>
        ) : (
          <div className="table-scroll">
            <table className="masters-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>SKU</th>
                  <th>Barcode</th>
                  <th>Attributes</th>
                  <th>Default</th>
                  <th>Status</th>
                  {manage ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {variants.map((variant) => (
                  <tr key={variant.id}>
                    <td>{variant.name}</td>
                    <td>{variant.sku ?? "—"}</td>
                    <td>{variant.barcode ?? "—"}</td>
                    <td>{attributesText(variant.attributes) || "—"}</td>
                    <td>{variant.is_default ? "Default" : "—"}</td>
                    <td>{variant.is_active ? "Active" : "Archived"}</td>
                    {manage ? (
                      <td>
                        <button
                          type="button"
                          className="inline-toggle"
                          onClick={() => editVariant(variant)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="inline-toggle"
                          disabled={variant.is_default}
                          title={
                            variant.is_default
                              ? "The default variant cannot be archived."
                              : undefined
                          }
                          onClick={() => void archiveVariant(variant)}
                        >
                          {variant.is_active ? "Archive" : "Restore"}
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {manage ? (
          <form
            className="variant-form"
            noValidate
            onSubmit={(event) => void saveVariant(event)}
          >
            <h3>{editingVariant ? "Edit variant" : "Add variant"}</h3>
            {variantError ? <p role="alert">{variantError}</p> : null}
            <div className="form-grid">
              <label>
                Name
                <input
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                />
                {nestedFieldError(variantErrors, "name") ? (
                  <span role="alert">
                    {nestedFieldError(variantErrors, "name")}
                  </span>
                ) : null}
              </label>
              <label>
                SKU
                <input
                  value={draft.sku}
                  onChange={(event) =>
                    setDraft({ ...draft, sku: event.target.value })
                  }
                />
                {nestedFieldError(variantErrors, "sku") ? (
                  <span role="alert">
                    {nestedFieldError(variantErrors, "sku")}
                  </span>
                ) : null}
              </label>
              <label>
                Barcode
                <input
                  value={draft.barcode}
                  onChange={(event) =>
                    setDraft({ ...draft, barcode: event.target.value })
                  }
                />
                {nestedFieldError(variantErrors, "barcode") ? (
                  <span role="alert">
                    {nestedFieldError(variantErrors, "barcode")}
                  </span>
                ) : null}
              </label>
              <label>
                Attributes
                <input
                  value={draft.attributes}
                  placeholder="size=A5, color=blue"
                  onChange={(event) =>
                    setDraft({ ...draft, attributes: event.target.value })
                  }
                />
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={draft.is_default}
                  onChange={(event) =>
                    setDraft({ ...draft, is_default: event.target.checked })
                  }
                />
                Default
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="primary-button">
                {editingVariant ? "Save variant" : "Add variant"}
              </button>
              {editingVariant ? (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setEditingVariant(null);
                    setDraft({ ...emptyVariant });
                  }}
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </form>
        ) : null}
      </section>
      {confirm ? (
        <div className="dialog-backdrop">
          <section
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="item-confirm-title"
          >
            <h2 id="item-confirm-title">
              {confirm === "archive" ? "Archive item?" : "Restore item?"}
            </h2>
            <p>
              {confirm === "archive"
                ? "Archiving marks this item inactive; it will remain in existing records."
                : "This item will be available for new transactions again."}
            </p>
            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setConfirm(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void performArchive()}
              >
                {confirm === "archive" ? "Archive item" : "Restore item"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
