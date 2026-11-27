# Remaining Backend Gaps — Dashboard and Executive View

## Status

The company-scoped `GET /api/v1/dashboard/summary` endpoint is the data source for the Dashboard and Executive view. Its live metric payload is now consumed using the shapes returned by the endpoint; supported metrics render with exact INR amounts, and unsupported feeds remain explicitly unavailable. The observed response has one outstanding metadata issue: `meta.timezone` is `null` for the selected company, although the documented contract expects an IANA timezone string.

The current company base currency is **INR**, confirmed by the business owner. The summary exposes the currency in response metadata. Record-level currencies and currency conversion are not implemented.

This list covers remaining backend work only. Existing endpoint filters, metric permissions, calculations, and current limitations are documented in `FRONTEND_API_GUIDE.md` under “Current dashboard/executive summary implementation (Phase 3).”

## Remaining contract correction

The frontend originally rejected the live response because it expected metric field shapes copied from the historical proposal examples in the API guide. The live endpoint does return these metrics; the frontend and current implementation documentation now reflect their actual shapes.

**Needed:** Populate `meta.timezone` with the company's configured IANA timezone, or a documented effective default when no company setting exists. Do not return `null` when the response contract promises a timezone.

**Acceptance:** Verify the API returns an IANA timezone for companies with and without an explicit timezone setting, and that date defaults and response metadata use the same effective timezone. The frontend displays “not configured” rather than guessing until this is fixed.

## Remaining backend work

### 1. Cash flow

**Current state:** `metrics.cash_flow` returns `not_supported`. Posted cash/bank balances are available, but the ledger does not reliably distinguish internal transfers from external inflows and outflows.

**Needed:** An authoritative cash movement source or a reliable internal-transfer classification, plus a company-scoped summary feed with date range, currency, direction, exact amount, and comparison behavior.

**Acceptance:** Internal transfers do not inflate inflow/outflow totals; totals reconcile to the approved cash/bank source; unavailable permissions or unsupported scope remain explicit.

### 2. Attention items

**Current state:** `metrics.attention_items` returns `not_supported`; there is no authoritative backend feed.

**Needed:** Define the qualifying conditions, severity, source record, status, ownership, and permission rules for each item before exposing a feed.

**Acceptance:** Each item is traceable to an authorized source record, has stable identity and lifecycle/status semantics, and is filtered by company and user permissions. Do not infer alerts in the frontend.

### 3. Normalized recent activity

**Current state:** `metrics.recent_activity` returns `not_supported`; existing domain records do not form a normalized, permission-aware activity stream.

**Needed:** A backend activity feed with stable event IDs, event time, actor, action/outcome, source type and ID, and an authorized destination link where available.

**Acceptance:** Events are company-scoped and permission-filtered, ordered deterministically, and do not expose sensitive fields from inaccessible source records.

### 4. Reconciliation exceptions

**Current state:** `metrics.reconciliation_exceptions` returns `not_supported`; there is no bank-reconciliation exception source/route.

**Needed:** An authoritative reconciliation and exception lifecycle, including statement/account scope, exception type, amount, status, and resolution information.

**Acceptance:** Exception counts and amounts come from persisted reconciliation records, are company/account scoped, and update when an exception is resolved. Do not derive exceptions from unmatched transactions in the browser.

### 5. Compliance obligations

**Current state:** `metrics.compliance_items` returns `not_supported`; authoritative obligation due dates, owners, and statuses are not modeled. A prepared filing payload is not evidence that a return was filed.

**Needed:** A backend source for applicable obligations with jurisdiction/entity, obligation type, due date, owner, status, and authoritative filing/submission state.

**Acceptance:** Only backend-confirmed submission state can be labeled filed; due dates, ownership, and status are auditable and permission-scoped. Estimated GST liability remains an estimate and must not be presented as a statutory filing value.

## Known finance limitations (not missing summary feeds)

- Sales debit notes are unsupported by the current document model.
- The GST metric is an estimate; it does not net returns/credit notes or calculate input-tax eligibility, statutory set-off, or a filed liability.
- Customer credits are reported separately and do not reduce invoice balances because credit-note allocation is not available.
- Current accounting records are interpreted in the company base currency, confirmed as INR for this deployment. There is no record-level currency or conversion support.

These behaviors must remain labeled accurately in the UI. Do not infer missing amounts or statuses from other widgets.

## Suggested delivery order

1. Define and approve the data model, source-of-truth, and permission rules for each feed.
2. Implement one feed at a time, beginning with reconciliation exceptions and recent activity if their source records are available.
3. Add company-scoped routes or additive summary metrics with explicit availability, pagination/bounds where needed, stable response schemas, and audit coverage.
4. Add backend tests for company isolation, permissions, empty versus unavailable data, date boundaries, exact monetary serialization, and source reconciliation.
5. Update the API guide and response examples when each feed ships; only then change the frontend from its current explicit unavailable state.
