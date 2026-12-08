# Customer Security Advance — Backend Contract

## Scope

This document records the backend contract supplied for the frontend Security
Advance integration. It describes one optional Security Advance per customer.
The feature remains separate from invoice, receipt, ledger, tax, and outstanding
balance calculations unless that behavior is designed separately.

## Customer create

Create a customer with `POST /api/v1/customers`. When the user enables Security
Advance, include the nested object in the same request:

```json
{
  "type": "customer",
  "display_name": "Acme Ltd",
  "security_advance": {
    "description": "Lease deposit",
    "amount": "25000.00",
    "from_date": "2026-12-01",
    "till_date": "2027-11-30"
  }
}
```

When Security Advance is not enabled, omit `security_advance`. A successful
create returns `201`.

## Customer update, add, edit, and delete

Update a customer with `PATCH /api/v1/customers/{customerId}`. The customer
detail page uses this endpoint to add or edit the advance:

```json
{
  "security_advance": {
    "description": "Lease deposit",
    "amount": "25000.00",
    "from_date": "2026-12-01",
    "till_date": "2027-11-30"
  }
}
```

A successful update returns `200`. PATCH semantics are:

- Omit `security_advance` to leave the existing value unchanged.
- Send `"security_advance": null` to delete the existing advance.
- Send the object to create or replace the customer's advance.

## Response shape

Create and update responses wrap the customer in `data`. The saved advance is
returned under `data.security_advance`; it is `null` when the customer has no
advance.

```json
{
  "data": {
    "id": 123,
    "type": "customer",
    "display_name": "Acme Ltd",
    "security_advance": {
      "id": 1,
      "customer_id": 123,
      "description": "Lease deposit",
      "amount": "25000.00",
      "from_date": "2026-12-01",
      "till_date": "2027-11-30"
    }
  }
}
```

For loading customer details, either supported endpoint may be used:

- `GET /api/v1/parties/{id}?type=customer`
- `GET /api/v1/customers/{customerId}`

The frontend uses the customer-specific GET endpoint when customer context is
known, avoiding ambiguity where customer and vendor IDs overlap. The response
uses the same `data.security_advance` shape.

## Validation

The supplied contract specifies:

- `amount` must be positive and have no more than two decimal places.
- `till_date` must be on or after `from_date`.

No required/optional rules were specified for `description`, `from_date`, or
`till_date` beyond the date-order rule. The frontend does not add stricter
requirements. Backend validation failures should use the existing API
field-error response shape so the form can present them inline.

## Frontend behavior

- The optional checkbox and conditional section are shown for customer
  creation, including the invoice customer drawer. The advance fields are sent
  only when enabled.
- Customer creation uses `POST /api/v1/customers`; vendor and generic party
  creation retain their existing `/api/v1/parties` endpoint.
- Customers can add, edit, or delete one Security Advance from the customer
  detail page. Delete sends `security_advance: null` and retains the existing
  confirmation flow.
- The detail view loads persisted data. Customer role is carried through
  customer list/detail/edit navigation so overlapping vendor/customer IDs are
  disambiguated.
- Existing permission checks continue to control access to mutations.
- No accounting calculations or other financial behavior are changed.

## Implementation and verification

The frontend implementation is in
[PartyPages.tsx](./src/features/masters/PartyPages.tsx),
[partyDataSource.ts](./src/features/masters/partyDataSource.ts),
[types.ts](./src/features/masters/types.ts),
[masterSchemas.mjs](./src/shared/api/masterSchemas.mjs), and
[partyMockDataSource.ts](./src/features/masters/partyMockDataSource.ts).
Focused UI and API contract tests are in
[partyPagesEdges.test.tsx](./src/test/partyPagesEdges.test.tsx) and
[partyDataSource.test.ts](./src/test/partyDataSource.test.ts).

The client normalizes numeric customer and advance IDs to strings internally;
the JSON request/response field names and decimal-string amount are unchanged.
