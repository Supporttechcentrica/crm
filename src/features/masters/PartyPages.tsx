import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { can, type Permission } from "../../shared/permissions";
import type { PartyType } from "./types";
import {
  getPartyDataSource,
  getStates,
  type PartyListResult,
  type StateOption,
} from "./partyDataSource";
import { ApiError } from "../../shared/api/httpClient";
import "./masters.css";

type Props = { permissions: Permission[]; companyId: string };

function partyTypeLabel(type: PartyType) {
  return type === "both"
    ? "Customer and vendor"
    : type === "customer"
      ? "Customer"
      : "Vendor";
}

function StatusChip({ active }: { active: boolean }) {
  return (
    <span className={`master-status ${active ? "is-active" : "is-archived"}`}>
      {active ? "Active" : "Archived"}
    </span>
  );
}

function apiFailureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const requestId = error.requestId ? ` Request ID: ${error.requestId}` : "";
    return `${error.message}${requestId}`;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

export function PartyListPage({ permissions, companyId }: Props) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(
    Number(searchParams.get("per_page") ?? 25),
  );
  const type = searchParams.get("type") ?? "all";
  const status = searchParams.get("status") ?? "all";
  const manage = can("party.manage", permissions);
  const [states, setStates] = useState<StateOption[]>([]);
  const [result, setResult] = useState<PartyListResult>({
    data: [],
    current_page: 1,
    last_page: 1,
    per_page: perPage,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    void getStates("public")
      .then((values) => {
        if (active) setStates(values);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        setLoading(true);
        setLoadError(null);
      }
    });
    void getPartyDataSource()
      .then((source) =>
        source.list(
          companyId,
          {
            q: debounced.length >= 2 ? debounced : undefined,
            type:
              type === "all"
                ? undefined
                : (type as "customer" | "vendor" | "both"),
            is_active: status === "all" ? undefined : status === "active",
            per_page: perPage,
            page,
          },
          controller.signal,
        ),
      )
      .then((value) => {
        if (!controller.signal.aborted) setResult(value);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(
            error instanceof Error
              ? (error as ApiError)
              : ({ message: "Unable to load parties." } as ApiError),
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, debounced, perPage, page, reloadCount, status, type]);

  const filtered = result.data;
  const lastPage = result.last_page;
  const safePage = Math.min(page, lastPage);
  const rows = filtered;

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
          <h1 tabIndex={-1}>Customers and vendors</h1>
        </div>
        {manage ? (
          <button
            type="button"
            className="primary-button"
            onClick={() => navigate("/masters/parties/new")}
          >
            New party
          </button>
        ) : null}
      </header>

      <div className="filter-bar" aria-label="Party filters">
        <label className="search-field">
          <span>Search by display name</span>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Enter at least 2 characters"
          />
        </label>
        <fieldset className="segmented-field">
          <legend>Type</legend>
          {[
            ["all", "All"],
            ["customer", "Customer"],
            ["vendor", "Vendor"],
            ["both", "Both"],
          ].map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={type === value ? "is-selected" : ""}
              aria-pressed={type === value}
              onClick={() => setFilter("type", value)}
            >
              {label}
            </button>
          ))}
        </fieldset>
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
            onChange={(event) => {
              const next = Number(event.target.value);
              setPerPage(next);
              setPage(1);
              setFilter("per_page", String(next));
            }}
          >
            {[25, 50, 100].map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </label>
      </div>

      {search.length === 1 ? (
        <p className="field-hint" role="status">
          Enter at least 2 characters to search.
        </p>
      ) : null}

      <div className="panel masters-table-panel">
        {loading ? (
          <div className="empty-state" role="status" aria-busy="true">
            Loading parties…
          </div>
        ) : loadError ? (
          <div className="empty-state" role="alert">
            <h2>Parties could not be loaded</h2>
            <p>{apiFailureMessage(loadError)}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setReloadCount((count) => count + 1)}
            >
              Retry
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <h2>No parties found</h2>
            <p>Adjust the filters or add a new party.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="masters-table">
              <thead>
                <tr>
                  <th>Display name</th>
                  <th>Type</th>
                  <th>GSTIN</th>
                  <th>State</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((party) => (
                  <tr key={party.id}>
                    <td>
                      <Link to={`/masters/parties/${party.id}`}>
                        {party.display_name}
                      </Link>
                    </td>
                    <td>{partyTypeLabel(party.type)}</td>
                    <td className="mono">{party.gstin ?? "—"}</td>
                    <td>
                      {states.find((state) => state.code === party.state_code)
                        ?.name ?? "—"}
                    </td>
                    <td>{party.email ?? "—"}</td>
                    <td className="mono">{party.phone ?? "—"}</td>
                    <td>
                      <StatusChip active={party.is_active} />
                    </td>
                    <td>
                      <Link
                        className="secondary-button"
                        to={`/masters/parties/${party.id}`}
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <nav className="pagination" aria-label="Party pagination">
          <p>
            Showing {result.total === 0 ? 0 : (safePage - 1) * perPage + 1}-
            {Math.min(safePage * perPage, result.total)} of {result.total}
          </p>
          <button
            type="button"
            className="secondary-button"
            disabled={safePage === 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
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
            onClick={() =>
              setPage((current) => Math.min(lastPage, current + 1))
            }
          >
            Next
          </button>
        </nav>
      </div>
    </section>
  );
}

export function PartyFormPage({ permissions, companyId }: Props) {
  const navigate = useNavigate();
  const { id } = useParams();
  const manage = can("party.manage", permissions);
  const [states, setStates] = useState<StateOption[]>([]);
  const [type, setType] = useState<PartyType>("customer");
  const [displayName, setDisplayName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [billing, setBilling] = useState("");
  const [billingCity, setBillingCity] = useState("");
  const [billingPostalCode, setBillingPostalCode] = useState("");
  const [shipping, setShipping] = useState("");
  const [sameAsBilling, setSameAsBilling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [similar, setSimilar] = useState<
    Array<{ id: string; display_name: string }>
  >([]);

  useEffect(() => {
    let active = true;
    void getStates("public")
      .then((values) => {
        if (active) setStates(values);
      })
      .catch(() => undefined);
    if (id) {
      void getPartyDataSource().then((source) =>
        source
          .get(companyId, id)
          .then((party) => {
            if (!active) return;
            setType(party.type);
            setDisplayName(party.display_name);
            setLegalName(party.legal_name ?? "");
            setEmail(party.email ?? "");
            setPhone(party.phone ?? "");
            setGstin(party.gstin ?? "");
            setStateCode(party.state_code ?? "");
            const billingAddress = party.addresses.find(
              (address) => address.type === "billing",
            );
            const shippingAddress = party.addresses.find(
              (address) => address.type === "shipping",
            );
            setBilling(billingAddress?.address_line1 ?? "");
            setBillingCity(billingAddress?.city ?? "");
            setBillingPostalCode(billingAddress?.postal_code ?? "");
            setShipping(shippingAddress?.address_line1 ?? "");
            setSameAsBilling(
              Boolean(
                billingAddress &&
                shippingAddress &&
                billingAddress.address_line1 === shippingAddress.address_line1,
              ),
            );
          })
          .catch((loadError: unknown) => {
            setError(apiFailureMessage(loadError));
          }),
      );
    }
    return () => {
      active = false;
    };
  }, [companyId, id]);

  useEffect(() => {
    if (displayName.length < 2) {
      const clearTimer = window.setTimeout(() => setSimilar([]), 0);
      return () => window.clearTimeout(clearTimer);
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void getPartyDataSource().then((source) =>
        source
          .list(
            companyId,
            { q: displayName, per_page: 5, page: 1 },
            controller.signal,
          )
          .then((value) => {
            if (!controller.signal.aborted) setSimilar(value.data);
          })
          .catch(() => undefined),
      );
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [companyId, displayName]);

  if (!manage) {
    return (
      <div className="notice-box" role="alert">
        This page is read-only because you do not have party.manage.
      </div>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      const source = await getPartyDataSource();
      const input = {
        type,
        display_name: displayName,
        legal_name: legalName || null,
        gstin: gstin || null,
        email: email || null,
        phone: phone || null,
        state_code: stateCode || null,
        billing_address: billing
          ? {
              address_line1: billing,
              city: billingCity,
              state_code: stateCode || null,
              postal_code: billingPostalCode || null,
              country: "IN",
            }
          : null,
        shipping_address: sameAsBilling
          ? null
          : shipping
            ? {
                address_line1: shipping,
                city: "",
                state_code: stateCode || null,
                country: "IN",
              }
            : null,
      };
      if (id) await source.update(companyId, id, input);
      else await source.create(companyId, input);
      navigate(id ? `/masters/parties/${id}` : "/masters/parties");
    } catch (caught) {
      setError(apiFailureMessage(caught));
      if (caught instanceof ApiError) {
        setFieldErrors(caught.errors);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="masters-page">
      <header className="page-header">
        <p className="eyebrow">Masters</p>
        <h1 tabIndex={-1}>{id ? "Edit party" : "New party"}</h1>
      </header>
      {error ? (
        <div className="error-box" role="alert">
          {error}
        </div>
      ) : null}
      {Object.keys(fieldErrors).length > 0 ? (
        <div className="error-box" role="alert" tabIndex={-1}>
          <strong>Review the highlighted fields</strong>
          <ul>
            {Object.entries(fieldErrors).map(([field, messages]) =>
              messages.map((message) => (
                <li key={`${field}-${message}`}>
                  {field}: {message}
                </li>
              )),
            )}
          </ul>
        </div>
      ) : null}
      <form className="panel master-form" onSubmit={submit}>
        <div className="form-grid">
          <label>
            <span>Type</span>
            <select
              value={type}
              onChange={(event) => setType(event.target.value as PartyType)}
            >
              <option value="customer">Customer</option>
              <option value="vendor">Vendor</option>
              <option value="both">Customer and vendor</option>
            </select>
          </label>
          <label>
            <span>
              Display name <strong aria-hidden="true">*</strong>
            </span>
            <input
              required
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              aria-describedby="similar-name-hint"
            />
          </label>
          <label>
            <span>Legal name</span>
            <input
              value={legalName}
              onChange={(event) => setLegalName(event.target.value)}
            />
          </label>
          <label>
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            <span>Phone</span>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              inputMode="tel"
            />
          </label>
          <label>
            <span>GSTIN</span>
            <input
              className="mono"
              value={gstin}
              onChange={(event) => {
                const value = event.target.value.toUpperCase();
                setGstin(value);
                if (/^\d{2}/.test(value)) setStateCode(value.slice(0, 2));
              }}
              placeholder="[TBC]"
            />
          </label>
          <label>
            <span>State</span>
            <select
              value={stateCode}
              onChange={(event) => setStateCode(event.target.value)}
            >
              <option value="">Select state</option>
              {states.map((state) => (
                <option key={state.code} value={state.code}>
                  {state.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {similar.length > 0 ? (
          <aside
            id="similar-name-hint"
            className="similar-panel"
            aria-live="polite"
          >
            <strong>Similar existing records</strong>
            <p>This is a hint, not a duplicate check.</p>
            <ul>
              {similar.map((party) => (
                <li key={party.id}>
                  <Link to={`/masters/parties/${party.id}`}>
                    {party.display_name}
                  </Link>
                </li>
              ))}
            </ul>
          </aside>
        ) : null}

        <div className="address-grid">
          <label>
            <span>Billing address line 1</span>
            <input
              value={billing}
              onChange={(event) => setBilling(event.target.value)}
            />
          </label>
          <label>
            <span>Billing city</span>
            <input
              value={billingCity}
              onChange={(event) => setBillingCity(event.target.value)}
            />
          </label>
          <label>
            <span>Billing postal code</span>
            <input
              className="mono"
              value={billingPostalCode}
              onChange={(event) => setBillingPostalCode(event.target.value)}
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={sameAsBilling}
              onChange={(event) => {
                setSameAsBilling(event.target.checked);
                if (event.target.checked) setShipping(billing);
              }}
            />
            <span>Same as billing</span>
          </label>
          <label>
            <span>Shipping address line 1</span>
            <input
              value={sameAsBilling ? billing : shipping}
              disabled={sameAsBilling}
              onChange={(event) => setShipping(event.target.value)}
            />
          </label>
        </div>

        <p className="field-hint">
          Format and state-prefix hints only. This does not confirm GSTN
          registration or checksum validity.
        </p>
        <div className="form-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => navigate(-1)}
          >
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? "Saving…" : "Save party"}
          </button>
        </div>
      </form>
    </section>
  );
}

export function PartyDetailPage({ permissions, companyId }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [party, setParty] = useState<import("./types").Party | null>(null);
  const [states, setStates] = useState<StateOption[]>([]);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmRef = useRef<HTMLElement>(null);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void getStates("public")
      .then((values) => {
        if (active) setStates(values);
      })
      .catch(() => undefined);
    if (id) {
      void getPartyDataSource()
        .then((source) => source.get(companyId, id, controller.signal))
        .then((value) => {
          if (active) setParty(value);
        })
        .catch((caught: unknown) => {
          if (active) {
            setDetailError(apiFailureMessage(caught));
          }
        })
        .finally(() => {
          if (active) setDetailLoading(false);
        });
    }
    return () => {
      active = false;
      controller.abort();
    };
  }, [companyId, id]);
  useEffect(() => {
    if (!confirmOpen) return;
    confirmRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen]);
  if (detailLoading) {
    return (
      <section role="status" className="empty-state">
        Loading party…
      </section>
    );
  }
  if (detailError) {
    return (
      <section className="empty-state" role="alert">
        <h1 tabIndex={-1}>Party unavailable</h1>
        <p>{detailError}</p>
      </section>
    );
  }
  if (!party) {
    return (
      <section className="empty-state" role="alert">
        <h1 tabIndex={-1}>Party not found</h1>
        <p>The requested party does not exist in the selected company.</p>
      </section>
    );
  }
  const manage = can("party.manage", permissions);
  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Party</p>
          <h1 tabIndex={-1}>{party.display_name}</h1>
          <div className="chip-row">
            <span className="master-type-chip">
              {partyTypeLabel(party.type)}
            </span>
            <StatusChip active={party.is_active} />
          </div>
        </div>
        {manage ? (
          <div className="chip-row">
            <button
              type="button"
              className="secondary-button"
              onClick={() => navigate(`/masters/parties/${party.id}/edit`)}
            >
              Edit
            </button>
            <button
              type="button"
              className={party.is_active ? "danger-button" : "secondary-button"}
              onClick={() => setConfirmOpen(true)}
            >
              {party.is_active ? "Archive" : "Restore"}
            </button>
          </div>
        ) : null}
      </header>
      <div className="detail-tabs" role="tablist" aria-label="Party sections">
        <button type="button" role="tab" aria-selected="true">
          Overview
        </button>
        <button type="button" role="tab" aria-selected="false">
          Addresses
        </button>
      </div>
      <div className="panel detail-grid">
        <dl>
          <dt>GSTIN</dt>
          <dd className="mono">{party.gstin ?? "—"}</dd>
          <dt>Email</dt>
          <dd>{party.email ?? "—"}</dd>
          <dt>Phone</dt>
          <dd className="mono">{party.phone ?? "—"}</dd>
          <dt>State</dt>
          <dd>
            {states.find((state) => state.code === party.state_code)?.name ??
              "—"}
          </dd>
        </dl>
      </div>
      <aside className="placeholder-panel">
        Statement and balances: available after the sales and receipts modules
      </aside>
      {confirmOpen ? (
        <div className="system-dialog-backdrop" role="presentation">
          <section
            ref={confirmRef}
            tabIndex={-1}
            className="system-idle-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="party-confirm-title"
          >
            <h2 id="party-confirm-title">
              {party.is_active ? "Archive this party?" : "Restore this party?"}
            </h2>
            <p>
              {party.is_active
                ? "Archiving marks this record inactive. It is not deleted."
                : "This restores the party to active status."}
            </p>
            <div className="system-dialog-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={party.is_active ? "danger-button" : "primary-button"}
                onClick={() => {
                  void getPartyDataSource().then(async (source) => {
                    try {
                      if (party.is_active) {
                        await source.archive(companyId, party.id);
                        setParty({ ...party, is_active: false });
                      } else {
                        const updated = await source.restore(
                          companyId,
                          party.id,
                        );
                        setParty(updated);
                      }
                      setConfirmOpen(false);
                    } catch (caught) {
                      setDetailError(apiFailureMessage(caught));
                      setConfirmOpen(false);
                    }
                  });
                }}
              >
                {party.is_active ? "Archive party" : "Restore party"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
