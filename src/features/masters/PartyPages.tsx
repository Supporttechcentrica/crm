import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiError } from "../../shared/api/httpClient";
import { can, type Permission } from "../../shared/permissions";
import {
  getGstDetails,
  getPartyDataSource,
  getStates,
  type GstRegistrationDetails,
  type StateOption,
} from "./partyDataSource";
import { MockModeBanner } from "./MockModeBanner";
import type { Party, PartyType } from "./types";
import "./masters.css";

type Props = { permissions: Permission[]; companyId: string };
type PartyKind = "customer" | "vendor";

function statusLabel(active: boolean) {
  return active ? "Active" : "Archived";
}

function typeLabel(type: PartyType) {
  return type === "both"
    ? "Customer and vendor"
    : type === "customer"
      ? "Customer"
      : "Vendor";
}

function partyError(error: unknown) {
  if (error instanceof ApiError) {
    return error.requestId
      ? `${error.message} Request ID: ${error.requestId}`
      : error.message;
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}

const GSTIN_FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function PartyListPage({
  permissions,
  companyId,
  partyType,
}: Props & { partyType?: PartyKind }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(
    Number(searchParams.get("per_page") ?? 25),
  );
  const type = partyType ?? searchParams.get("type") ?? "all";
  const status = searchParams.get("status") ?? "all";
  const [states, setStates] = useState<StateOption[]>([]);
  const [rows, setRows] = useState<Party[]>([]);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const manage = can("party.manage", permissions);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    void getStates()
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
      .then((result) => {
        if (!controller.signal.aborted) {
          setRows(result.data);
          setTotal(result.total);
          setLastPage(result.last_page);
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(partyError(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [companyId, debounced, page, perPage, reload, status, type]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
  };

  return (
    <section className="masters-page">
      {manage ? (
        <div className="masters-page-toolbar">
          <button
            type="button"
            className="primary-button"
            onClick={() =>
              navigate(
                partyType
                  ? `/masters/${partyType}s/new`
                  : "/masters/parties/new",
              )
            }
          >
            {partyType ? `New ${partyType}` : "New party"}
          </button>
        </div>
      ) : null}
      <MockModeBanner />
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
        {!partyType ? (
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
        ) : null}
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
              setPerPage(Number(event.target.value));
              setPage(1);
              setFilter("per_page", event.target.value);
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
          <div className="empty-state" role="status">
            Loading parties…
          </div>
        ) : null}
        {!loading && error ? (
          <div className="empty-state" role="alert">
            <h2>Parties could not be loaded</h2>
            <p>{error}</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : null}
        {!loading && !error && rows.length === 0 ? (
          <div className="empty-state">
            <h2>No parties found</h2>
            <p>Adjust the filters or add a new party.</p>
          </div>
        ) : null}
        {!loading && !error && rows.length > 0 ? (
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
                    <td>{typeLabel(party.type)}</td>
                    <td className="mono">{party.gstin ?? "—"}</td>
                    <td>
                      {states.find((state) => state.code === party.state_code)
                        ?.name ?? "—"}
                    </td>
                    <td>{party.email ?? "—"}</td>
                    <td className="mono">{party.phone ?? "—"}</td>
                    <td>
                      <span
                        className={`master-status ${party.is_active ? "is-active" : "is-archived"}`}
                      >
                        {statusLabel(party.is_active)}
                      </span>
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
        ) : null}
        {!loading && !error ? (
          <nav className="pagination" aria-label="Party pagination">
            <p>
              Showing {total === 0 ? 0 : (page - 1) * perPage + 1}-
              {Math.min(page * perPage, total)} of {total}
            </p>
            <button
              type="button"
              className="secondary-button"
              disabled={page === 1}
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
              disabled={page === lastPage}
              onClick={() => setPage((value) => Math.min(lastPage, value + 1))}
            >
              Next
            </button>
          </nav>
        ) : null}
      </div>
    </section>
  );
}

export function PartyFormPage({
  permissions,
  companyId,
  defaultType,
}: Props & { defaultType?: PartyKind }) {
  const navigate = useNavigate();
  const { id } = useParams();
  const manage = can("party.manage", permissions);
  const [states, setStates] = useState<StateOption[]>([]);
  const [type, setType] = useState<PartyType>(defaultType ?? "customer");
  const [displayName, setDisplayName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [fetchingGstDetails, setFetchingGstDetails] = useState(false);
  const [gstFetchError, setGstFetchError] = useState("");
  const [gstFetchStatus, setGstFetchStatus] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [billing, setBilling] = useState("");
  const [billingCity, setBillingCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [shipping, setShipping] = useState("");
  const [sameAsBilling, setSameAsBilling] = useState(false);
  const [similar, setSimilar] = useState<Party[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const gstLookupController = useRef<AbortController | null>(null);
  const fetchedGstin = useRef("");
  const manuallyEditedGstFields = useRef(
    new Set<keyof GstRegistrationDetails>(),
  );

  useEffect(
    () => () => {
      gstLookupController.current?.abort();
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void getStates()
      .then((values) => {
        if (active) setStates(values);
      })
      .catch(() => undefined);
    if (id) {
      void getPartyDataSource()
        .then((source) => source.get(companyId, id))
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
          setBilling(billingAddress?.address_line1 ?? "");
          setBillingCity(billingAddress?.city ?? "");
          setPostalCode(billingAddress?.postal_code ?? "");
        })
        .catch((caught) => {
          if (active) setError(partyError(caught));
        });
    }
    return () => {
      active = false;
    };
  }, [companyId, id]);

  useEffect(() => {
    if (displayName.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void getPartyDataSource()
        .then((source) =>
          source.list(
            companyId,
            { q: displayName, per_page: 5, page: 1 },
            controller.signal,
          ),
        )
        .then((result) => {
          if (!controller.signal.aborted) setSimilar(result.data);
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [companyId, displayName]);

  const fetchGstRegistration = async (manual = false) => {
    const normalizedGstin = gstin.trim().toUpperCase();
    if (id || !GSTIN_FORMAT.test(normalizedGstin)) return;
    if (
      gstLookupController.current ||
      (!manual && fetchedGstin.current === normalizedGstin)
    ) {
      return;
    }

    const controller = new AbortController();
    gstLookupController.current = controller;
    setFetchingGstDetails(true);
    setGstFetchError("");
    setGstFetchStatus("");
    try {
      const details = await getGstDetails(normalizedGstin, controller.signal);
      if (controller.signal.aborted) return;

      setGstin(normalizedGstin);
      const gstStateCode = normalizedGstin.slice(0, 2);
      setStateCode(
        states.some((state) => state.code === gstStateCode) ? gstStateCode : "",
      );
      const fetchedField = (
        current: string,
        field: keyof GstRegistrationDetails,
        fetched: string | undefined,
      ) =>
        current.trim() && manuallyEditedGstFields.current.has(field)
          ? current
          : (fetched ?? "");
      setLegalName((value) =>
        fetchedField(value, "legalName", details.legalName),
      );
      setDisplayName((value) =>
        fetchedField(
          value,
          "tradeName",
          details.tradeName ?? details.legalName,
        ),
      );
      setBilling((value) =>
        fetchedField(value, "addressLine1", details.addressLine1),
      );
      setBillingCity((value) => fetchedField(value, "city", details.city));
      setPostalCode((value) =>
        fetchedField(value, "postalCode", details.postalCode),
      );
      fetchedGstin.current = normalizedGstin;
      setGstFetchStatus(
        "GST details fetched. Review the filled fields before saving.",
      );
    } catch (caught) {
      if (!controller.signal.aborted) setGstFetchError(partyError(caught));
    } finally {
      if (gstLookupController.current === controller) {
        gstLookupController.current = null;
        setFetchingGstDetails(false);
      }
    }
  };

  if (!manage)
    return (
      <>
        <MockModeBanner />
        <div className="notice-box" role="alert">
          This page is read-only because you do not have party.manage.
        </div>
      </>
    );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      const source = await getPartyDataSource();
      const input = {
        type: id ? type : (defaultType ?? type),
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
              postal_code: postalCode || null,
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
      navigate(
        id
          ? `/masters/parties/${id}`
          : defaultType
            ? `/masters/${defaultType}s`
            : "/masters/parties",
      );
    } catch (caught) {
      setError(partyError(caught));
      if (caught instanceof ApiError) setFieldErrors(caught.errors);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="masters-page party-form-page">
      <MockModeBanner />
      {error ? (
        <div className="error-box" role="alert">
          {error}
        </div>
      ) : null}
      {Object.keys(fieldErrors).length > 0 ? (
        <div className="error-box" role="alert">
          <strong>Review the fields</strong>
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
      <form className="panel master-form party-form" onSubmit={submit}>
        <div className="party-form-meta">
          <p className="party-required-note">
            <strong aria-hidden="true">*</strong> Required fields
          </p>
        </div>
        <section
          className="party-form-section"
          aria-labelledby="party-profile-heading"
        >
          <header className="party-section-heading">
            <span className="party-section-number" aria-hidden="true">
              01
            </span>
            <div>
              <h2 id="party-profile-heading">Profile &amp; contact</h2>
              <p>Identity and primary contact details for this relationship.</p>
            </div>
          </header>
          <div className="form-grid party-fields-grid">
            {!defaultType || id ? (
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
            ) : null}
            <label>
              <span>
                Display name <strong aria-hidden="true">*</strong>
              </span>
              <input
                required
                value={displayName}
                onChange={(event) => {
                  manuallyEditedGstFields.current.add("tradeName");
                  setDisplayName(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Legal name</span>
              <input
                value={legalName}
                onChange={(event) => {
                  manuallyEditedGstFields.current.add("legalName");
                  setLegalName(event.target.value);
                }}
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
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </label>
          </div>
        </section>
        {similar.length > 0 ? (
          <aside className="similar-panel">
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
        <section
          className="party-form-section"
          aria-labelledby="party-tax-heading"
        >
          <header className="party-section-heading">
            <span className="party-section-number" aria-hidden="true">
              02
            </span>
            <div>
              <h2 id="party-tax-heading">Tax registration</h2>
              <p>GSTIN and the state linked to this registration.</p>
            </div>
          </header>
          <div className="form-grid party-fields-grid party-tax-grid">
            <div className="gstin-field">
              <label htmlFor="party-gstin">
                <span>GSTIN</span>
              </label>
              <input
                id="party-gstin"
                className="mono"
                value={gstin}
                onChange={(event) => {
                  const value = event.target.value.toUpperCase();
                  gstLookupController.current?.abort();
                  gstLookupController.current = null;
                  fetchedGstin.current = "";
                  setFetchingGstDetails(false);
                  setGstFetchError("");
                  setGstFetchStatus("");
                  setGstin(value);
                  const statePrefix = value.match(/^\d{2}/)?.[0];
                  setStateCode(
                    statePrefix &&
                      states.some((state) => state.code === statePrefix)
                      ? statePrefix
                      : "",
                  );
                }}
                onBlur={() => {
                  if (!id) void fetchGstRegistration();
                }}
              />
              {!id ? (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={
                    busy ||
                    fetchingGstDetails ||
                    !GSTIN_FORMAT.test(gstin.trim().toUpperCase())
                  }
                  onClick={() => void fetchGstRegistration(true)}
                >
                  {fetchingGstDetails
                    ? "Fetching GST details…"
                    : "Fetch GST details"}
                </button>
              ) : null}
            </div>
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
          {fetchingGstDetails ? (
            <p className="field-hint party-gst-feedback" role="status">
              Fetching GST registration details…
            </p>
          ) : null}
          {gstFetchStatus ? (
            <p className="field-hint party-gst-feedback" role="status">
              {gstFetchStatus}
            </p>
          ) : null}
          {gstFetchError ? (
            <div className="error-box party-gst-error" role="alert">
              <p>{gstFetchError}</p>
              <button
                type="button"
                className="secondary-button"
                disabled={fetchingGstDetails}
                onClick={() => void fetchGstRegistration(true)}
              >
                Retry GST lookup
              </button>
            </div>
          ) : null}
          <p className="field-hint party-tax-note">
            Format and state-prefix hints only. This does not confirm GSTN
            registration or checksum validity.
          </p>
        </section>
        <section
          className="party-form-section"
          aria-labelledby="party-address-heading"
        >
          <header className="party-section-heading">
            <span className="party-section-number" aria-hidden="true">
              03
            </span>
            <div>
              <h2 id="party-address-heading">Addresses</h2>
              <p>
                Billing and shipping details for correspondence and fulfilment.
              </p>
            </div>
          </header>
          <div className="address-grid party-fields-grid party-address-grid">
            <label>
              <span>Billing address line 1</span>
              <input
                value={billing}
                onChange={(event) => {
                  manuallyEditedGstFields.current.add("addressLine1");
                  setBilling(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Billing city</span>
              <input
                value={billingCity}
                onChange={(event) => {
                  manuallyEditedGstFields.current.add("city");
                  setBillingCity(event.target.value);
                }}
              />
            </label>
            <label>
              <span>Billing postal code</span>
              <input
                className="mono"
                value={postalCode}
                onChange={(event) => {
                  manuallyEditedGstFields.current.add("postalCode");
                  setPostalCode(event.target.value);
                }}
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
        </section>
        <div className="form-actions party-form-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => navigate(-1)}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={busy || fetchingGstDetails}
          >
            {busy ? "Saving…" : `Save ${defaultType ?? "party"}`}
          </button>
        </div>
      </form>
    </section>
  );
}

export function PartyDetailPage({ permissions, companyId }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [party, setParty] = useState<Party | null>(null);
  const [states, setStates] = useState<StateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void getStates()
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
        .catch((caught) => {
          if (active) {
            if (caught instanceof ApiError && caught.status === 404)
              setParty(null);
            else if (caught instanceof Error && caught.message === "404")
              setParty(null);
            else setError(partyError(caught));
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
      controller.abort();
    };
  }, [companyId, id]);

  useEffect(() => {
    if (!confirm) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirm(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirm]);

  if (loading)
    return (
      <section className="empty-state" role="status">
        Loading party…
      </section>
    );
  if (error)
    return (
      <section className="empty-state" role="alert">
        <h1 tabIndex={-1}>Party unavailable</h1>
        <p>{error}</p>
      </section>
    );
  if (!party)
    return (
      <section className="empty-state" role="alert">
        <h1 tabIndex={-1}>Party not found</h1>
        <p>The requested party does not exist in the selected company.</p>
      </section>
    );

  const manage = can("party.manage", permissions);
  const changeStatus = async () => {
    try {
      const source = await getPartyDataSource();
      if (party.is_active) {
        await source.archive(companyId, party.id);
        setParty({ ...party, is_active: false });
      } else {
        setParty(await source.restore(companyId, party.id));
      }
      setConfirm(false);
    } catch (caught) {
      setError(partyError(caught));
      setConfirm(false);
    }
  };

  return (
    <section className="masters-page">
      <header className="page-header masters-header">
        <div>
          <p className="eyebrow">Party</p>
          <h1 tabIndex={-1}>{party.display_name}</h1>
          <div className="chip-row">
            <span className="master-type-chip">{typeLabel(party.type)}</span>
            <span
              className={`master-status ${party.is_active ? "is-active" : "is-archived"}`}
            >
              {statusLabel(party.is_active)}
            </span>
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
              onClick={() => setConfirm(true)}
            >
              {party.is_active ? "Archive" : "Restore"}
            </button>
          </div>
        ) : null}
      </header>
      <MockModeBanner />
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
      {confirm ? (
        <div className="system-dialog-backdrop" role="presentation">
          <section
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
                onClick={() => setConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={party.is_active ? "danger-button" : "primary-button"}
                onClick={() => void changeStatus()}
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
