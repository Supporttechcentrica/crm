# Customer Security Advance — Backend Handoff

## Purpose

Add an optional Security Advance record to a customer, allow it to be managed
later from the customer detail page, and keep it separate from invoice,
receipt, and ledger calculations unless that behavior is explicitly designed.

This document describes the current frontend prototype and a proposed contract
for backend review. The proposed API and data model are not implemented or
finalized.

## Current frontend work

### Customer creation

- The customer create form has an optional **Security Advance** checkbox.
- When checked, section **04** appears with Description, Amount, From Date, and
  Till Date.
- The checkbox is available in standalone customer creation and the invoice
  customer drawer. It is not shown for vendor creation or edit forms.
- Turning the checkbox off hides the section; entered values remain in the
  current form draft if it is turned back on.
- **Important:** submit currently ignores these fields. The existing customer
  create request and response types are unchanged, so no Security Advance is
  saved yet.

### Customer detail page

- The customer detail page shows a Security Advance panel for records whose
  current type is exactly `customer`. It is not shown for `vendor` or `both`
  records.
- Users with the existing `party.manage` permission can add, edit, and delete
  one temporary record. Delete requires confirmation.
- **Important:** the panel uses page-local state only. It is not loaded from or
  saved to the backend and is lost on navigation or reload.
- The fields have no required, amount, or date-range validation yet.

The current frontend implementation is in
[PartyPages.tsx](./src/features/masters/PartyPages.tsx), styled in
[masters.css](./src/features/masters/masters.css), with coverage in
[partyPagesEdges.test.tsx](./src/test/partyPagesEdges.test.tsx).

## Proposed data shape

The UI currently supports one Security Advance per customer. If that matches
the product requirement, a nullable object can represent whether it exists:

```json
{
  "id": "advance-123",
  "description": "Lease deposit",
  "amount": "25000.00",
  "from_date": "2026-12-01",
  "till_date": "2027-11-30"
}
```

Recommendations:

- Represent `amount` as a decimal string in API JSON to avoid binary
  floating-point precision loss. The backend should enforce its established
  monetary precision and scale.
- Represent dates as date-only ISO values (`YYYY-MM-DD`); they are not
  timestamps and should not be timezone-shifted.
- In the customer response, expose `security_advance` as this object or `null`.
  The object’s presence means enabled; a separate `enabled` boolean is not
  necessary.
- On customer creation, include the object only when the checkbox is selected.
  The unchecked representation (omit the property or send `null`) needs to be
  agreed and documented.

### Example customer-create payload

This is a proposed addition to the existing party create body, not the current
frontend request:

```json
{
  "type": "customer",
  "display_name": "Acme Retail",
  "legal_name": "Acme Retail Private Limited",
  "gstin": null,
  "email": "accounts@example.test",
  "phone": "9876500001",
  "state_code": "27",
  "billing_address": null,
  "shipping_address": null,
  "security_advance": {
    "description": "Lease deposit",
    "amount": "25000.00",
    "from_date": "2026-12-01",
    "till_date": "2027-11-30"
  }
}
```

The exact existing party fields and their nullability should remain governed by
the current API contract.

## Suggested API design for review

The existing party API is company-scoped and uses
`/api/v1/parties` and `/api/v1/parties/{party}`. A nested, singular resource
would match the current one-record UI:

| Operation | Suggested route | Success |
|---|---|---|
| Read customer detail | `GET /api/v1/parties/{party}` | `200`, including `security_advance: object \| null` |
| Add an advance | `POST /api/v1/parties/{party}/security-advance` | `201`, created object |
| Edit the advance | `PATCH /api/v1/parties/{party}/security-advance` | `200`, updated object |
| Delete the advance | `DELETE /api/v1/parties/{party}/security-advance` | `204` |

Use the established company-scope and authorization conventions. The backend
should verify that the party belongs to the active company and is eligible for
customer Security Advance data. Suggested permissions are the existing
`party.view` for reading and `party.manage` for mutations.

If customers may have multiple Security Advances, use a collection resource
instead (for example, `GET/POST /api/v1/parties/{party}/security-advances` and
`PATCH/DELETE /api/v1/parties/{party}/security-advances/{advanceId}`). That
would require an explicit frontend design change because the current UI is
single-record.

## Suggested persistence and validation

For a one-record-per-customer design, use a child record with:

- An identifier, company identifier, and customer/party foreign key.
- Description, exact decimal amount, and date-only `from_date` / `till_date`.
- The project’s standard audit timestamps and creator/updater metadata, if
  applicable.
- A uniqueness constraint for the customer foreign key, if one record per
  customer is confirmed.

Use a database decimal type, not floating point. Confirm whether deletion is
hard or soft deletion based on the project’s audit requirements.

Backend/product decisions required before validation is implemented:

1. Are Description, Amount, From Date, and Till Date all required when enabled?
2. Must Amount be greater than zero, and what precision/maximum is supported?
3. Are both dates required? Must From Date be on or before Till Date?
4. Is the feature limited to `type: "customer"`, or should `type: "both"` also
   qualify? The current UI follows the customer-only decision.
5. Is there one record per customer or can a customer have multiple records?
6. Should create customer plus Security Advance be atomic? Recommended if the
   advance is included in the customer-create request.
7. Should a Security Advance affect accounting, tax, receipts, outstanding
   balances, or the existing “Customer advances available” metric? The current
   frontend treats it as a separate informational record and changes none of
   those values.

Validation errors should use the existing API error format so the frontend can
show field-level errors. Common responses to define include `403` for missing
permission, `404` for an unknown customer/advance, `409` for duplicate creation
if the resource is singular, and `422` for invalid fields.

## Frontend integration after contract approval

Once the backend contract is agreed, the frontend follow-up should:

1. Add the response type and Zod validation for `security_advance` in
   `src/features/masters/types.ts` and `src/shared/api/masterSchemas.mjs`.
2. Update `PartyMutationInput` and the party data source in
   `src/features/masters/partyDataSource.ts`.
3. Include the optional nested object in customer creation only when enabled;
   preserve the existing request when it is not selected.
4. Replace detail-page local state with server-loaded data and the agreed
   create/update/delete requests. Keep loading, permission, and API error
   states explicit.
5. Update mock data and add request/response contract tests, including no
   Security Advance, successful CRUD, validation errors, and permission errors.
6. Confirm whether “one record” remains the product rule before retaining the
   current single-record detail UI.

## Current frontend validation status

The focused Security Advance tests, typecheck, lint, formatting check, and
production build passed. The full Vitest suite had two unrelated existing
GSTIN-copy assertions fail because they could not find the “Copy GSTIN” button;
all other tests passed in that run.
