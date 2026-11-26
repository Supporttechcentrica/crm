# Frontend API Integration Guide

**Guide version:** 1.4 | **Last updated:** 2026-11-24

This guide describes the existing Laravel API so the frontend can build screens against the implemented behavior. It is an API integration guide, not a UI design specification. The server is the source of truth for validation, permissions, and company access. Section 16 records current comparison items and outstanding backend/business decisions; proposed contracts there are not available API behavior.

## 1. Base URL and request conventions

Local development base URL:

```text
http://100.75.195.102:8000/api/v1
```

Send JSON with `Accept: application/json`. For JSON request bodies, also send `Content-Type: application/json`.

Authenticated endpoints use a Sanctum bearer token:

```http
Authorization: Bearer <access_token>
```

Every company-scoped endpoint also requires:

```http
X-Company-ID: <selected_company_id>
```

Set the selected company from the user's memberships, and send its ID with every company-scoped API call. Never trust a company ID from an unverified URL or form; the API checks membership and scopes records to that company.

Frontend API clients should:

- Keep the base URL configurable for local, test, and production environments.
- Add bearer and company headers centrally (for example, in one fetch/Axios client).
- Avoid sending the bearer token in URLs or logging it.
- Send only fields relevant to the action; updates generally support partial payloads.
- Treat IDs as opaque identifiers and use the IDs returned by the API.

### Shared TypeScript request helper

The following framework-independent helper shows the required request wiring. Configure `API_BASE_URL` per environment and call with a company ID only for company-scoped routes.

```ts
const API_BASE_URL = "http://100.75.195.102:8000/api/v1";

type ApiFailure = Error & {
  status: number;
  errors?: Record<string, string[]>;
  requestId?: string;
};

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
  companyId?: number,
): Promise<T | undefined> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");

  if (options.body instanceof FormData) {
    headers.delete("Content-Type");
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (companyId !== undefined) {
    headers.set("X-Company-ID", String(companyId));
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });
  if (response.status === 204 || response.status === 304) {
    return undefined;
  }

  const payload = await response.json();
  if (!response.ok) {
    const failure: ApiFailure = Object.assign(
      new Error(payload.message ?? "Request failed."),
      {
        status: response.status,
        errors: payload.errors,
        requestId: response.headers.get("X-Request-ID") ?? undefined,
      },
    );
    throw failure;
  }

  return payload as T;
}
```

For JSON writes, pass `body: JSON.stringify(formValues)`. For file imports, pass a `FormData` body; the helper leaves its `Content-Type` unset so the browser can add the multipart boundary:

```ts
const form = new FormData();
form.append("file", file);

const result = await apiRequest<{ imported_count: number }>(
  "/data-exchange/import/parties",
  { method: "POST", body: form },
  token,
  companyId,
);
```

`apiRequest` is for JSON responses. It returns `undefined` for `204` and `304`; on a `304`, keep the existing cached value rather than replacing it. For PDF, CSV, XLSX, or XML downloads, read a `Blob` instead of calling `response.json()`:

```ts
async function apiDownload(
  path: string,
  token: string,
  companyId: number,
): Promise<Blob> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      Accept: "*/*",
      Authorization: `Bearer ${token}`,
      "X-Company-ID": String(companyId),
    },
  });

  if (!response.ok) {
    const payload = await response.json();
    const failure: ApiFailure = Object.assign(
      new Error(payload.message ?? "Download failed."),
      {
        status: response.status,
        errors: payload.errors,
        requestId: response.headers.get("X-Request-ID") ?? undefined,
      },
    );
    throw failure;
  }

  return response.blob();
}
```

Catch `ApiFailure` at the form/page boundary: map `errors[field]` to field validation UI, and show `message` for general errors. Do not retry failed writes automatically.

## 2. Authentication and company selection

### Register the first user and company

`POST /auth/register`:

```json
{
  "name": "Example Owner",
  "email": "owner@example.com",
  "password": "Strong!Pass123",
  "password_confirmation": "Strong!Pass123",
  "company": {
    "legal_name": "Example Company",
    "trade_name": "Example",
    "state_code": "27",
    "currency": "INR"
  }
}
```

Registration creates the user, company, owner membership, default units, and a bearer token. A successful response is `201`:

```json
{
  "message": "Registration successful.",
  "token_type": "Bearer",
  "access_token": "<token>",
  "user": { "id": 1, "name": "Example Owner", "email": "owner@example.com" },
  "company": { "id": 1, "legal_name": "Example Company" }
}
```

Use the returned token and company ID in subsequent requests. Passwords must be at least eight characters with uppercase and lowercase letters, numbers, and symbols. This is a public self-registration endpoint in the current API; production enablement, bootstrap protection, and first-admin provisioning are not implemented or specified. Do not treat this endpoint as an approved-user invitation flow.

### Login and restore a session

- `POST /auth/login` with `{ "email": "...", "password": "..." }` issues a bearer token after password verification.
- A successful login has this shape (nullable values and company entries depend on the user):

```json
{
  "status": "authenticated",
  "message": "Login successful.",
  "token_type": "Bearer",
  "access_token": "<token>",
  "expires_at": "2026-11-18T12:00:00.000000Z",
  "last_login_at": null,
  "last_login_ip": null,
  "user": {
    "id": 1,
    "name": "Example User",
    "email": "user@example.com",
    "must_change_password": false
  },
  "companies": [
    {
      "id": 1,
      "legal_name": "Example Company",
      "trade_name": "Example",
      "gstin": null,
      "role": "owner",
      "permissions": ["company.view", "company.manage"]
    }
  ]
}
```

- `expires_at` is an ISO 8601 UTC timestamp for the newly issued token. `last_login_at` and `last_login_ip` are the previous successful login's timestamp and IP, or `null` if there was no previous login. The successful login updates these values for future responses.
- Each `companies[]` entry includes `role` (string or `null`) and `permissions` (array of effective permission-name strings) for that company. Users with no memberships receive an empty array.
- `GET /auth/me` returns the signed-in user's current last-login values, password-change flag, and company memberships:

```json
{
  "user": {
    "id": 1,
    "name": "Example User",
    "email": "user@example.com",
    "last_login_at": "2026-11-18T12:00:00.000000Z",
    "last_login_ip": "127.0.0.1",
    "must_change_password": false
  },
  "companies": [
    {
      "id": 1,
      "legal_name": "Example Company",
      "trade_name": "Example",
      "gstin": null,
      "role": "owner",
      "permissions": ["company.view", "company.manage"]
    }
  ]
}
```

- `GET /auth/me` returns `last_login_at` as the most recent successful login at request time (ISO 8601 UTC or `null`), `last_login_ip` as its IP address (string or `null`), and `must_change_password` as a boolean.

- `GET /permissions` currently returns the full sorted permission-name catalogue for the `sanctum` guard, not the signed-in user's effective permissions. Its shape is `{ "data": ["accounting.view", "company.manage"] }` (the actual list may vary as permissions are added). Do not use this catalogue alone to decide which controls the current user can use.
- For a company-specific role, use the `role` and `permissions` values returned by login or `/auth/me`; `/roles` describes the role catalogue and `/members` describes memberships. The server remains authoritative for every request.
- `POST /auth/logout` revokes the current token; requests made with that token afterward return `401`. Clear the local token after success.
- Call `/auth/me` after restoring a saved token.
- `GET /companies` lists the signed-in user's companies (paginated).
- `POST /companies` creates an additional company for the signed-in user.

After `POST /companies`, call `/auth/me`, confirm the new company is in the refreshed `companies` array, then select it. When a user has several companies, provide a company selector. Changing company should update the selected ID, clear or switch company-scoped caches, and reload company-scoped data.
Bearer tokens are scoped to the user's company memberships and permissions at issuance, and server-side role checks still apply on every request. The API supports selecting a newly created company after refreshing `/auth/me`; for membership or permission changes made elsewhere, sign in again to obtain an updated scope. Company removal or permission removal takes effect immediately through the server-side membership and role checks. Use `expires_at` to display the token's absolute expiration; do not infer it from client-side timers.

### Company branding and invoice settings

Company basics are available through `GET/PATCH /company`. GST document configuration also uses:

- `GET /company/seller-settings`
- `PATCH /company/seller-settings`

The seller-settings payload includes:

```json
{
  "name": "TECHCENTRICA INDIA PRIVATE LIMITED",
  "gstin": "22AAACT0001A1Z5",
  "pan": "AAACT0001A",
  "address": "Company address",
  "state_code": "22",
  "mobile": "9876543210",
  "email": "finance@example.com",
  "website": "https://example.com",
  "logo_data_uri": "data:image/png;base64,<base64-logo-data>",
  "upi_qr_code_data_uri": "data:image/png;base64,<base64-qr-data>",
  "signature_data_uri": "data:image/png;base64,<base64-signature-data>",
  "upi_id": "business@upi",
  "bank_name": "Example Bank",
  "account_holder": "TECHCENTRICA INDIA PRIVATE LIMITED",
  "account_number": "1234567890",
  "ifsc": "EXAM0000001",
  "branch": "Raipur",
  "default_notes": "Thank you for your business.",
  "default_terms": "Payment is due by the due date.",
  "watermark_text": "TECHCENTRICA",
  "powered_by_logo_path": "/storage/company/powered-by.png"
}
```

Use `logo_data_uri` and `upi_qr_code_data_uri` as the image sources; do not use their legacy `*_path` fields for company logo or QR previews or invoice rendering. The company settings page provides PNG, JPEG, and WebP file pickers (maximum 1 MB per image) and sends each selected image as a base64 data URI through `PATCH /company/seller-settings`. The signature picker uses `signature_data_uri` in the same way. Ensure the API's normal CORS configuration permits the frontend origin and JSON PATCH requests.

The company update payload also accepts `company_code`, `pan`, and `website`. Set `company_code`, for example `1TC`, to produce the GST numbering format `INV-1TC/2026-27/065`. If no company code is configured, the legacy numbered format remains in use.

### Route access and permission gates

All routes below are relative to `/api/v1`. “Bearer” means send the bearer token; “Company” means send both the bearer token and `X-Company-ID`.

| Route group                                                                                           | Access                                                    | Permission                                                                  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------- |
| `/gst/states`, `/gst/validate-gstin`, `/gst/fetch-details`                                           | Public                                                    | None                                                                        |
| `/auth/register`, `/auth/login`                                                                       | Public; limited to 6 requests/minute                      | None                                                                        |
| `/auth/me`, `/auth/logout`, `/auth/password/change`, `/auth/sessions`, `/companies`, `POST /companies`, `/permissions` | Bearer                                                    | Authenticated user                                                          |
| `/company` GET/PATCH                                                                                  | Company                                                   | `company.view` / `company.manage`                                           |
| `/company/seller-settings` GET/PATCH                                                                  | Company                                                   | `company.view` / `company.manage`                                           |
| `/roles`, `/members` GET                                                                              | Company                                                   | `members.view`                                                              |
| `/members` POST/PUT/DELETE; `/members/{userId}/password/reset`                                        | Company                                                   | `members.manage`                                                            |
| `/branches` and `/branches/{id}`                                                                      | Company                                                   | `branch.view` for GET; `branch.manage` for writes                           |
| `/financial-years` and `/financial-years/{id}`                                                        | Company                                                   | `financial_year.view` for GET; `financial_year.manage` for writes           |
| `/masters/{units,hsn-sac-codes,tax-rates}`                                                            | Company                                                   | `master.view` for GET; `master.manage` for writes                           |
| `/audit-logs`                                                                                         | Company                                                   | `audit.view`                                                                |
| `/parties` and `/parties/{id}`                                                                        | Company                                                   | `party.view` for GET; `party.manage` for writes                             |
| `/products` and `/products/{id}`; variants routes                                                     | Company                                                   | `product.view` for GET; `product.manage` for writes                         |
| `/price-lists` and `/price-lists/{id}`; item routes                                                   | Company                                                   | `price_list.view` for GET; `price_list.manage` for writes                   |
| `/warehouses` and `/warehouses/{id}`                                                                  | Company                                                   | `warehouse.view` for GET; `warehouse.manage` for writes                     |
| `/warehouses/{id}/opening-stock`                                                                      | Company                                                   | `opening_stock.view` for GET; `opening_stock.manage` for writes             |
| `/accounts` and `/accounts/{id}`; account ledger                                                      | Company                                                   | `accounting.view` for GET; `accounting.manage` for writes                   |
| `/journals` and `/journals/{id}`                                                                      | Company                                                   | `accounting.view` for GET; `accounting.manage` for writes                   |
| `/accounting/trial-balance`                                                                           | Company                                                   | `accounting.report.view`                                                    |
| `/financial-years/{id}/period-locks`                                                                  | Company                                                   | `accounting.view` for GET; `accounting.period.manage` for writes            |
| `/accounting/document-mappings`                                                                       | Company                                                   | `accounting.view` for GET; `accounting.manage` for writes                   |
| `/sales/documents` and `/sales/documents/{id}`                                                        | Company                                                   | `sales.view` for GET; `sales.manage` for writes and lifecycle actions       |
| `/purchases/documents` and `/purchases/documents/{id}`                                                | Company                                                   | `purchase.view` for GET; `purchase.manage` for writes and lifecycle actions |
| `/payments`, `/payments/{id}`, `/payments/outstanding-aging`                                          | Company                                                   | `payment.view`                                                              |
| `/payments/receipts`, `/payments/payments`, `/payments/{id}/allocations`, `/payments/razorpay/orders` | Company                                                   | `payment.manage`                                                            |
| `/payments/reminders`                                                                                 | Company                                                   | `payment.reminder.manage`                                                   |
| `/payments/razorpay/webhook`                                                                          | Public, signature-verified; limited to 60 requests/minute | None                                                                        |
| `/compliance/reports/*`, `/compliance/submissions`                                                    | Company                                                   | `compliance.view`                                                           |
| `/compliance/e-invoices/*/prepare`, `/compliance/e-way-bills/*/prepare`                               | Company                                                   | `compliance.manage`                                                         |
| Sales/purchase document `/pdf` and `/shares` routes, sales `/whatsapp-share`                          | Company                                                   | `output.view`                                                               |
| Sales/purchase document `/email` and sales `/resend-email` routes                                     | Company                                                   | `output.manage`                                                             |
| `/data-exchange/export/*`                                                                             | Company                                                   | `data_exchange.view`                                                        |
| `/data-exchange/import/*`                                                                             | Company                                                   | `data_exchange.manage`                                                      |

Use the role matrix in section 14 to decide which controls to show. The backend remains authoritative: a hidden button is not a substitute for handling a `403`.

## 3. Response and error handling

### Paginated lists

Most list endpoints return Laravel's paginator object:

```json
{
  "current_page": 1,
  "data": [],
  "first_page_url": "...",
  "from": null,
  "last_page": 1,
  "last_page_url": "...",
  "links": [],
  "next_page_url": null,
  "path": "...",
  "per_page": 25,
  "prev_page_url": null,
  "to": null,
  "total": 0
}
```

Use `data` for the rows and `current_page`, `last_page`, and `total` for paging controls. The default page size is 25. Send `?per_page=...` for a size from 1 to 100. Fetch additional pages only when needed; do not load an entire table to populate a list.

Response envelopes:

- Collection endpoints generally return Laravel paginators, often as `{ "data": [...] , "links": ..., "meta": ... }`.
- Individual create and update responses wrap the returned record as `{ "data": { ... } }`, including companies, branches, financial years, parties, products/variants, price lists, warehouses, legal entities, masters, accounts, journals, payments, and trading documents.
- Registration is an exception: it returns the auth fields plus a single top-level `company` object, not `{ "data": ... }`.
- Login and `/auth/me` use their auth shapes described below; they do not use `{ "data": ... }`.
- `/companies` is paginated and returns `{ "data": <paginator> }`, while `/roles`, `/permissions`, `/gst/states`, and `/accounting/document-mappings` use resource-specific `{ "data": ... }` payloads.
- Reports and action endpoints may return `{ "data": ... }` with an operation-specific object rather than a database record.
- `204 No Content` is returned by successful deletes and some archive actions; it has no JSON body. Remove the row locally or refresh the list.
- `304 Not Modified` is returned only for conditional master requests described below; retain the cached payload.

"Restore a session" means restore a previously stored bearer token, then call `GET /auth/me`; it does not mean calling `/auth/login` again or expecting an auth response with a `data` envelope.

### Errors

Validation errors return `422`, commonly:

```json
{
  "message": "The given data was invalid.",
  "errors": {
    "email": ["The email field must be a valid email address."]
  }
}
```

Display field-level errors from `errors`; display `message` for a general error. Other useful statuses:

| Status | Meaning                                                               | Frontend behavior                                                                                                                                                 |
| ------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `401`  | Missing, invalid, or revoked token; invalid login                     | For protected requests, clear the invalid session and show sign-in; for a login failure, show the error without treating it as a previously authenticated session |
| `403`  | User lacks permission for this action                                 | Hide/disable management controls when possible; still handle server denial                                                                                        |
| `404`  | Record or company is not available in the selected company            | Show not found or refresh the current view                                                                                                                        |
| `409`  | Conflict, such as duplicate member or protected owner/default variant | Show the returned message                                                                                                                                         |
| `422`  | Invalid fields or business rule                                       | Show field errors and keep the form values                                                                                                                        |
| `429`  | Rate limit reached                                                    | Show a retry message; avoid automatic rapid retries                                                                                                               |

The API rate limits are 120 requests per minute per company and 600 total per authenticated user when `X-Company-ID` is supplied; authenticated requests without company context are limited to 120 per minute per user. Unauthenticated requests are limited to 120 per minute per IP. Login and registration have a stricter limit of six requests per minute. A `429` response may include `Retry-After`; wait before retrying and do not automatically replay mutations. This request throttle is not an account lockout or progressive-delay policy.

API responses include `Cache-Control: private, no-store, max-age=0` by default to prevent sensitive company data from being stored by intermediaries or browsers. `GET /masters/units`, `/masters/hsn-sac-codes`, and `/masters/tax-rates` instead return a company-scoped `ETag` with `Cache-Control: private, max-age=0, must-revalidate`; send the saved value in `If-None-Match` to receive `304 Not Modified` when unchanged. Re-fetch after a master mutation, and never share ETags or responses between companies. API responses also include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and a generated `X-Request-ID` header. The current API does not guarantee a `code` or `request_id` field in every error body; some errors contain only `message`, validation errors commonly contain `message` and `errors`, and `X-Request-ID` is the supported request-ID location. Read the header for support reports. Do not log bearer tokens or sensitive request bodies.

## 4. Foundation screens

| Screen/use                  | Endpoints                                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| State selector              | `GET /gst/states`                                                                                                                                               |
| Optional GSTIN format check | `POST /gst/validate-gstin` with `{ "gstin": "27AAPFU0939F1ZV" }`                                                                                                |
| Company settings (`/admin/company-settings`) | `GET/PATCH /company`; `GET/PATCH /company/seller-settings` for invoice branding, including logo and QR data URIs |
| Branches                    | `GET/POST /branches`; `GET/PUT/PATCH/DELETE /branches/{branch}`                                                                                                 |
| Financial years             | `GET/POST /financial-years`; `GET/PUT/PATCH/DELETE /financial-years/{financial_year}`                                                                           |
| Units, HSN/SAC, tax rates   | `GET/POST /masters/units`, `/masters/hsn-sac-codes`, `/masters/tax-rates`; each resource also supports item `GET`, `PUT/PATCH`, and `DELETE`                    |
| Team and access             | `GET /members`, `GET /roles`, `GET /permissions`; owner/admin can manage members using `POST /members`, `PUT /members/{userId}`, and `DELETE /members/{userId}` |
| Audit history               | `GET /audit-logs`                                                                                                                                               |

Member creation requires that the member has already registered. Send their email and one of `admin`, `accountant`, or `viewer`.

### Foundation request fields

These are the supported fields for frontend forms. For update calls, send only changed fields unless otherwise noted.

| Resource / action                          | Required fields                                                            | Optional fields / notes                                                                                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Register `POST /auth/register`             | `name`, `email`, `password`, `password_confirmation`, `company.legal_name` | `company.trade_name`, `company.gstin`, `company.email`, `company.phone`, `company.address`, `company.state_code`, `company.postal_code`, `company.currency` |
| Create another company `POST /companies`   | `legal_name`                                                               | `trade_name`, `gstin`, `email`, `phone`, `address`, `state_code`, `postal_code`, `currency`                                                                 |
| Update company `PATCH /company`            | No fields are individually required                                        | Partial update; send supported fields to change: `legal_name`, `trade_name`, `gstin`, `email`, `phone`, `address`, `state_code`, `postal_code`, `currency`  |
| Branch                                     | On create: `name`, `code`                                                  | `address`, `state_code`, `postal_code`, `gstin`, `is_active`                                                                                                |
| Financial year                             | `name`, `start_date`, `end_date`                                           | `is_current`, `status` (`open` or `closed`); dates cannot overlap another company financial year                                                            |
| Unit                                       | On create: `code`, `name`                                                  | `symbol`, `is_active`                                                                                                                                       |
| HSN/SAC code                               | `code`, `type`, `description`                                              | `type` is `hsn` or `sac`; HSN length is 2, 4, 6, or 8 digits; SAC length is 6 digits                                                                        |
| Tax rate                                   | `name`, `type`, `rate`                                                     | `type` is `gst`, `cess`, `tds`, or `tcs`; `rate` is 0–100; optional `effective_from`, `effective_to`, `is_active`                                           |
| Add member `POST /members`                 | `email`, `role`                                                            | Email must belong to a user who has already registered; role is `admin`, `accountant`, or `viewer`                                                          |
| Change member role `PUT /members/{userId}` | `role`                                                                     | Same assignable roles as above; the last owner cannot be demoted                                                                                            |

GSTIN validation is format-and-state-only. It does **not** query GSTN or validate the GSTIN checksum.

Live GSTIN registration details can be requested separately with:

- `POST /gst/fetch-details` with `{ "gstin": "33AAACC1206D1ZN" }`
- Configure `GST_PROVIDER_BASE_URL`, `GST_PROVIDER_API_KEY`, `GST_PROVIDER_TIMEOUT`, and `GST_PROVIDER_CACHE_TTL` on the server.
- The endpoint sends `x-api-key: GST_PROVIDER_API_KEY` to `GET {GST_PROVIDER_BASE_URL}/v1/gstin/{GSTIN}`.
- Successful provider responses are cached for 24 hours by default and returned as `provider` in the API response.
- `00AAAAA0000A1ZT` is the provider test GSTIN; provider test mode may return sample data and must not be treated as a real registration.

The server normalizes an accepted GSTIN to uppercase and trimmed text. A GSTIN must be 15 characters and match the format
`[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]`, with a recognized two-digit GST state code. If `state_code` is
also supplied, it must equal the GSTIN's first two digits.

Validation uses these exact responses:

| Case | Status | Field/error |
| --- | --- | --- |
| Duplicate GSTIN for a company | `422` | `errors.gstin: ["The gstin has already been taken."]` |
| Duplicate GSTIN for a party within the selected company | `422` | `errors.gstin: ["The gstin has already been taken."]` |
| Duplicate GSTIN for a legal entity | `422` | `errors.gstin: ["The gstin has already been taken."]` |
| Invalid format or unknown state prefix | `422` | `errors.gstin: ["The gstin must be a valid GSTIN format with a recognized GST state code."]` |
| GSTIN length is not 15 characters | `422` | `errors.gstin: ["The gstin field must be 15 characters."]` |
| Company/branch/legal-entity GSTIN state does not match `state_code` | `422` | `errors.gstin: ["The gstin state code must match the GSTIN."]` |
| Party GSTIN state does not match `state_code` | `422` | `{"message":"The party state code must match the GSTIN."}` |

For `POST /auth/register`, validation keys are nested: duplicate or invalid GSTIN values appear under
`errors["company.gstin"]`. For example, the two format rules produce
`"The company.gstin field must be 15 characters."` and
`"The company.gstin must be a valid GSTIN format with a recognized GST state code."`. A wrong state prefix produces
`"The company.gstin state code must match the GSTIN."`; a duplicate produces
`"The company.gstin has already been taken."`

Do not infer that a format-valid GSTIN is registered or checksum-valid. GSTIN uniqueness is enforced only where the endpoint
defines a unique rule: company GSTINs are unique globally, party GSTINs are unique within a company, and legal-entity
GSTINs are unique globally in the current database schema and validation rule. Branch GSTINs do not have a duplicate
uniqueness rule.

### Foundation response mapping

- `GET /gst/states` returns `{ "data": [{ "code": "27", "name": "Maharashtra" }] }`; use `code` for `state_code`.
- `GET /companies` returns `{ "data": <paginator> }`; each company record includes the database record's company fields. Registration returns a single `company` object, while login and `/auth/me` return a `companies` array.
- `GET /roles` returns `{ "data": [{ "id", "name", "guard_name", "permissions": [{ "id", "name" }] }] }`.
- `GET /permissions` returns `{ "data": ["permission.name", ...] }`.
- Company, branch, financial-year, legal-entity, party, product/variant, price-list, warehouse, master, account,
  journal, payment, and trading-document detail/create/update responses wrap the record as `{ "data": { ... } }`.
  Their collection responses are paginators or cursor-paginated objects as documented for that resource.
- Member list is a paginator whose `data` rows contain `id`, `name`, `email`, and `role`. Add/update return `{ "data": { "id", "name", "email", "role" } }`.
- GSTIN format validation returns `{ "valid": true, "gstin": "...", "state": { "code": "...", "name": "..." }, "verification": "format_only" }`.

The API has no self-service forgotten-password/reset-token route or refresh-token route. It does have authenticated password change and an admin-driven temporary-password reset for company members. It defines no frontend framework or server-driven UI schema.

## 5. Phase 2 screens and endpoints

All routes in this section require both authentication and `X-Company-ID`.

### Customers and vendors

Use `GET /parties` for a paginated list. Optional query parameters:

- `q`: prefix search on display name; send at least two characters.
- `type`: `customer`, `vendor`, or `both`.
- `is_active`: `true` or `false`.
- `per_page`: 1–100.

Routes: `GET/POST /parties`; `GET/PUT/PATCH/DELETE /parties/{party}`.

Create/update with `POST /parties` and `PUT/PATCH /parties/{party}`. Example:

```json
{
  "type": "customer",
  "display_name": "Acme Retail",
  "legal_name": "Acme Retail Limited",
  "gstin": "27AAPFU0939F1ZV",
  "state_code": "27",
  "email": "accounts@example.com",
  "phone": "9876543210",
  "billing_address": {
    "address_line1": "10 Market Road",
    "city": "Mumbai",
    "state_code": "27",
    "postal_code": "400001",
    "country": "IN"
  },
  "shipping_address": null
}
```

Addresses are optional. Send an address object to create or update it; send `null` to remove that address. `GET /parties/{party}` and create/update responses include an `addresses` array. `DELETE /parties/{party}` archives the party by setting it inactive; it does not physically delete it.

Supported party fields are `type`, `display_name`, `legal_name`, `gstin`, `email`, `phone`, `state_code`, `is_active`, `billing_address`, and `shipping_address`. Each address supports `name`, `address_line1` (required when the address is provided), `address_line2`, `city` (required), `state_code`, `postal_code`, and `country` (two-letter code, defaults to `IN`). The response's address array contains address records with `type` set to `billing` or `shipping`.

### Products, services, and variants

Use `GET /products` with optional `q` (prefix search on name/SKU, minimum two characters), `type` (`product` or `service`), `is_active`, and `per_page`.

Routes: `GET/POST /products`; `GET/PUT/PATCH/DELETE /products/{product}`. List rows contain `id`, `type`, `name`, `sku`, `unit_id`, `hsn_sac_code_id`, `tax_rate_id`, `is_active`, and `variants_count`.

Create a product/service with `POST /products`. The unit, HSN/SAC code, and optional tax rate must belong to the selected company. HSN is required for products; SAC is required for services. If `variants` is omitted, the API creates a default variant. If variants are supplied but none is marked default, the first is made default.

```json
{
  "type": "product",
  "name": "Desk Lamp",
  "sku": "LAMP-001",
  "unit_id": 1,
  "hsn_sac_code_id": 3,
  "tax_rate_id": 2,
  "variants": [
    {
      "name": "Black",
      "sku": "LAMP-001-BLK",
      "attributes": { "color": "Black" },
      "is_default": true
    }
  ]
}
```

Use `GET /products/{product}` for details. Variant management is separate:

- `GET /products/{product}/variants`
- `POST /products/{product}/variants`
- `PUT /products/{product}/variants/{variant}`
- `DELETE /products/{product}/variants/{variant}`

To change the default variant, set `is_default: true` on the new variant; the API clears the previous default. The current default variant cannot be archived until another is selected. `DELETE /products/{product}` archives the product.

Product form fields are `type`, `name`, `sku`, `unit_id`, `hsn_sac_code_id`, and optional `description`, `tax_rate_id`, `is_active`, and `variants`. Product SKU must be unique within the company and cannot duplicate another product variant SKU. A variant supports `name`, optional `sku`, `barcode`, `attributes` (string key/value pairs), `is_default`, and `is_active`; SKU and barcode values must be unique within the company. Product create/detail responses include the linked `unit`, `hsnSacCode`, `taxRate`, and `variants` relations. Product lists return selected fields and `variants_count`, not the complete variant list.

### Price lists

Use `GET /price-lists` with optional `q` (name prefix, minimum two characters), `type` (`sales` or `purchase`), `is_active`, and `per_page`.

Routes: `GET/POST /price-lists`; `GET/PUT/PATCH/DELETE /price-lists/{priceList}`. Collection rows include `id`, `name`, `type`, `currency`, `effective_from`, `effective_to`, `is_default`, `is_active`, and `items_count`.

Create with `POST /price-lists`; optional `items` can initialize up to 100 entries:

```json
{
  "name": "Retail",
  "type": "sales",
  "currency": "INR",
  "effective_from": "2026-04-01",
  "effective_to": null,
  "is_default": true,
  "items": [{ "variant_id": 5, "price": "125.00" }]
}
```

Item reads and updates:

- `GET /price-lists/{priceList}/items?per_page=25`
- `POST /price-lists/{priceList}/items` with `{ "items": [{ "variant_id": 5, "price": "130.00" }] }`

The item endpoint accepts 1–100 distinct variants per request and upserts prices. A company can have one default list per type (`sales` or `purchase`); making a list default clears the previous default for that type. Deleting a list archives it and clears its default flag.

Price-list create/update fields are `name`, `type`, `currency`, `effective_from`, `effective_to`, `is_default`, and `is_active`. `effective_to` cannot precede `effective_from`; an inactive list cannot be default. Price-list collection/detail rows include `items_count`; fetch item details from the dedicated paginated items route. Each item response includes `price_list_id`, `product_variant_id`, `price`, and the related variant and product. For writes, use `variant_id` in the request; it maps to the stored `product_variant_id`.

### Warehouses and opening stock

Use `GET /warehouses` with optional `q` (prefix search on name/code), `branch_id`, `is_active`, and `per_page`. Create with `POST /warehouses`:

Routes: `GET/POST /warehouses`; `GET/PUT/PATCH/DELETE /warehouses/{warehouse}`.

```json
{
  "name": "Main Warehouse",
  "code": "MAIN",
  "branch_id": null,
  "address": "Industrial Area"
}
```

Opening stock is a starting balance per warehouse and product variant, not an inventory movement history. Only active product variants can be stocked; service variants cannot. Use:

- `GET /warehouses/{warehouse}/opening-stock?per_page=25`
- `POST /warehouses/{warehouse}/opening-stock`

Example request (up to 100 distinct variants):

```json
{
  "as_of_date": "2026-04-01",
  "items": [{ "variant_id": 5, "quantity": "50.000", "unit_cost": "80.00" }]
}
```

Posting the same variant again updates its opening quantity, cost, and date. The response is a paginated opening-stock list.

Warehouse fields are `name`, `code`, and optional `branch_id`, `address`, and `is_active`; a selected branch must belong to the selected company. Warehouse collection/detail rows include `opening_stocks_count`. Opening-stock response rows include `warehouse_id`, `product_variant_id`, `quantity`, `unit_cost`, `as_of_date`, and related variant/product summaries. Quantities allow up to three decimal places; unit costs allow up to two.

## 6. Phase 3 accounting screens and endpoints

All routes in this section require authentication and `X-Company-ID`. Monetary values should be submitted as decimal strings with at most two fractional digits.

### Chart of accounts and account ledger

Routes: `GET/POST /accounts`; `GET/PUT/PATCH/DELETE /accounts/{account}`. Lists support `q` (two or more characters, code/name prefix), `type`, `parent_id`, `is_active`, and `per_page` (1–100).

Create an account with:

```json
{
  "code": "1000",
  "name": "Cash",
  "type": "asset",
  "parent_id": null,
  "is_group": false
}
```

Account types are `asset`, `liability`, `equity`, `income`, and `expense`. A parent must be an active group of the same type; group accounts cannot receive journal lines. Accounts with children cannot be archived, and an account with posted journal history cannot change its type or parent.

Accounts expose `is_payment_account`; receipts should use `GET /accounts?type=asset&is_active=true&is_payment_account=true&per_page=100` so receivables, tax, and other asset accounts are not offered as deposit accounts. Authorized admins can set the flag with `PATCH /accounts/{account}` and `{"is_payment_account": true}`.

Use `GET /accounts/{account}/ledger?financial_year_id={id}&from_date=2026-04-01&to_date=2026-04-30&per_page=50`. Dates are optional and default to the selected financial year's range. The ledger contains posted entries only and uses cursor pagination. Each row includes debit, credit, document details, `running_balance`, and `balance_side`; send the returned `next_cursor` as `cursor` to load more rows.

### Draft and posted journals

Routes: `GET/POST /journals`; `GET/PUT/PATCH/DELETE /journals/{journal}`; `POST /journals/{journal}/post`. List filters include `financial_year_id`, `status` (`draft` or `posted`), `from_date`, `to_date`, and `per_page`.

Journal list and detail responses include `financial_year_id` as the record ID and a `financial_year` object with `name`, `start_date`, and `end_date` (ISO 8601 timestamps). Display the financial-year name or date range from that object, not `financial_year_id`.

Create a draft:

```json
{
  "financial_year_id": 1,
  "entry_date": "2026-04-02",
  "reference": "Opening-1",
  "narration": "Initial funds",
  "lines": [
    { "account_id": 1, "debit": "100.00", "credit": "0.00" },
    { "account_id": 2, "debit": "0.00", "credit": "100.00" }
  ]
}
```

A journal requires 2–100 lines. Each line must have exactly one positive debit or credit, and all accounts must be active leaf accounts in the selected company. Drafts may be saved before balancing; posting requires exact debit/credit equality. The server assigns a number only when posting succeeds, so drafts and failed posts do not consume numbers. When `company_code` is configured, the journal format is `JV-{CompanyCode}/{FY}/{3-digit sequence}`; otherwise the legacy `JV-{financial-year-name}-{six-digit-sequence}` format remains. Posted journals are immutable; create a correcting journal instead. Drafts can be updated or deleted.

Tax Invoice issue creates a linked journal voucher automatically. It contains debit Accounts Receivable and credits for service/sales income plus IGST/CGST/SGST output payable as applicable. Recording payment creates the linked bank/UPI receipt entry. Journal display columns for GST vouchers should be Account, Debit, Credit, and Narration. Linked journal rows include `invoice_id`/invoice relationship and `voucher_no` when used.

### Trial balance and accounting period locks

Use `GET /accounting/trial-balance?financial_year_id={id}&as_of_date=2026-04-30&per_page=100`. It returns `financial_year`, `as_of_date`, aggregate debit/credit totals, an `is_balanced` flag, and a paginated `data` list. Only posted journals dated on or before `as_of_date` are included.

Period locks are listed with `GET /financial-years/{id}/period-locks` and created with `POST /financial-years/{id}/period-locks`:

```json
{
  "start_date": "2026-04-01",
  "end_date": "2026-04-30",
  "reason": "Month-end close"
}
```

Dates are inclusive and must fall within the financial year. Overlapping lock ranges are rejected; posting on a locked date returns `409`. A financial year with journal entries or locks cannot have its dates changed or be deleted.

## 7. Phase 4 sales and purchase documents

All document routes require authentication and `X-Company-ID`. Monetary values are decimal strings with up to two fractional digits; quantities support up to three. Every document supports at most 100 lines. Lists accept `document_type`, `status`, `party_id`, `from_date`, `to_date`, and `per_page` (1–100), and use cursor pagination.

### Document routes and types

Sales: `GET/POST /sales/documents`, `GET/PUT/PATCH/DELETE /sales/documents/{id}`. Purchase routes use `/purchases/documents` instead. Both support:

- `POST /sales/documents/{id}/issue` or `/purchases/documents/{id}/issue` — issue a draft; numbering is allocated only after successful posting.
- `POST /sales/documents/{id}/convert` or `/purchases/documents/{id}/convert` — create a draft from an issued source document.
- `POST /sales/documents/{id}/cancel` or `/purchases/documents/{id}/cancel` — cancel an issued non-accounting document. Invoices and returns with posted journals cannot be cancelled; create a credit/debit note instead.

Supported `document_type` values:

| Sales               | Purchases             |
| ------------------- | --------------------- |
| `sales_quote`       | `purchase_order`      |
| `sales_proforma`    |                       |
| `sales_order`       | `purchase_invoice`    |
| `delivery_challan`  | `purchase_return`     |
| `sales_invoice`     | `purchase_debit_note` |
| `sales_return`      |                       |
| `sales_credit_note` |                       |

The standard sales create form offers only `sales_invoice`, `sales_quote`, and `sales_proforma`. Sales orders, delivery challans, returns, and credit notes remain valid API/history types and should be created through the supported conversion flows where applicable; existing records remain readable. Journal vouchers belong to accounting and must not be sent to `/sales/documents`.

Sales and purchase document list and detail responses include `financial_year_id` as the record ID and a `financial_year` object with `name`, `start_date`, and `end_date` (ISO 8601 timestamps). Display the financial-year name or date range from that object, not `financial_year_id`.

For `sales_invoice` creation, use the company’s open `financial_year_id` and an active customer `party_id` (`both` parties are also valid). Each line supplies `item_name`, `hsn_sac_code`, `quantity`, and `unit_price`; `description`, `tax_rate_id`, and `tax_inclusive` are optional. Do not send `variant_id`, `copy_type`, or `warehouse_id` for this invoice contract. `copy_label` is the printed copy label (for example, `ORIGINAL FOR RECIPIENT`). Monetary calculations use minor currency units and round at line/tax calculation boundaries; display returned line and document totals as authoritative instead of recomputing them in the browser.

Quotes and proforma invoices continue to use catalog lines with `variant_id`, `quantity`, and `unit_price`; `description`, `discount_percent`, `tax_rate_id`, and `cess_rate_id` are optional. For those document types, `tax_rate_id` defaults to the product tax rate. For stock-tracked non-invoice documents, include `warehouse_id` where required by the API. Confirm tax rounding with your CA and compliance provider before go-live.

Example `POST /sales/documents` invoice body:

```json
{
  "financial_year_id": 1,
  "document_type": "sales_invoice",
  "document_date": "2026-06-05",
  "due_date": "2026-06-15",
  "copy_label": "ORIGINAL FOR RECIPIENT",
  "party_id": 10,
  "place_of_supply": "22",
  "supply_category": "domestic",
  "notes": "Thank you for your business.",
  "terms": "Payment is due by the due date.",
  "lines": [
    {
      "item_name": "Monthly Retainer",
      "hsn_sac_code": "998313",
      "description": "June 2026 (01.06.2026 - 30.06.2026)",
      "quantity": "1.000",
      "unit_price": "16500.00",
      "tax_rate_id": 3,
      "tax_inclusive": true
    }
  ]
}
```

Invoice drafts may include optional `notes` and `terms` values. New invoices prefill these from the seller settings `default_notes` and `default_terms`; the user can override them for the individual invoice.

The response is an envelope containing `data` and `idempotent_replay`. `data` contains the draft document, party snapshot, line tax calculations, and root-level totals such as `subtotal`, `cgst_total`, `sgst_total`, `igst_total`, and `grand_total`. For the example above, the server returns a taxable subtotal of `13983.05`, CGST of `1258.47`, SGST of `1258.48`, and a grand total of `16500.00`. Use these returned decimal strings as authoritative values.

For quotations, retain `valid_until` and `quote_status` where applicable. `tax_inclusive` is `true` when `unit_price` is the tax-inclusive amount; set it to `false` or omit it for tax-exclusive pricing.

Send an `Idempotency-Key` header on document creation and conversion (8–100 characters using letters, numbers, `.`, `_`, `:`, or `-`). A retry with the same key and payload returns the original document; reusing the key with a different payload returns `409`. Keep the same key only when retrying the same user action; generate a new key for a new document.

New documents are drafts. `POST /sales/documents/{id}/issue` or the purchase equivalent validates the financial year and period lock, assigns a per-type sequence, and posts tax invoices/returns atomically. Quotes, proformas, orders, and challans do not create accounting entries. Drafts may be updated or deleted; issued tax invoices are immutable and support only cancellation/credit-note workflows. Journal posting follows the existing Phase 3 accounting rules.

When document or payment approval is enabled, `owner` and `admin` users issue/post directly and receive `200` with the issued document or posted payment. Other roles receive `202` with a pending approval. An admin must only approve a request submitted by another role; admin approvals can be shown by the normal approval endpoints.

GST document numbering uses separate sequences per document type and financial year:

```text
INV-{CompanyCode}/{FY}/{3-digit sequence}
QT-{CompanyCode}/{FY}/{3-digit sequence}
PF-{CompanyCode}/{FY}/{3-digit sequence}
JV-{CompanyCode}/{FY}/{3-digit sequence}
```

Example: `INV-1TC/2026-27/065`. The financial year runs April to March. The backend allocates numbers inside a transaction/lock so a retry or concurrent request does not duplicate or skip an allocated sequence.

### Conversion and return behavior

Conversions require an issued source document and follow the supported workflow:

- Quote → proforma invoice or tax invoice
- Quote → sales order
- Proforma invoice → tax invoice
- Order/delivery challan → sales invoice
- Purchase order → purchase invoice
- Sales invoice → sales return or credit note
- Purchase invoice → purchase return or debit note

`POST /sales/documents/{sourceId}/convert` requires `document_type` and an `Idempotency-Key`; `document_date`, `due_date`, `reference`, `notes`, and `lines` may be overridden. If `lines` is omitted, source lines are copied. For a partial return, provide each selected source variant and its return quantity; other line fields inherit from the source line:

```json
{
  "document_type": "sales_credit_note",
  "document_date": "2026-04-04",
  "lines": [{ "variant_id": 1, "quantity": "1.000" }]
}
```

Returns and credit/debit notes must reference an issued sales/purchase invoice for the same party. Return quantities cannot exceed the remaining invoice quantity for each variant; draft return quantities reserve that quantity until the draft is deleted or issued.

### GST, totals, and accounting mappings

- For domestic supplies, intra-state GST is split into CGST/SGST; inter-state GST is calculated as IGST using the company/branch state versus place of supply.
- When seller state code and place-of-supply state code match, split GST equally between CGST and SGST. When they differ, use IGST.
- Tax-inclusive line prices return a rounded taxable amount and tax amount. Taxable value plus tax must equal the line/document total.
- Export and SEZ categories are zero-rated by this calculation. Cess is calculated separately.
- Optional TDS/TCS rates contribute to the document totals; purchase documents can use reverse charge. The exact calculation and totals are returned by the API—use them rather than recalculating in the browser.
- Default ledger mappings are provisioned for each company. Use `GET /accounting/document-mappings` to read them and `PATCH /accounting/document-mappings` to update any subset of the account IDs. Each mapped account must be an active, non-group account in the company with the required type.
- Invoice and return journals are balanced and link the receivable/payable party to the control-account line. These documents obey the selected financial year's status and period locks.

Phase 4 itself does not include payment processing; see Phase 5 below. Inventory issue/receipt behavior is described in Phase 6.

## 8. Phase 5 receipts, payments, and outstanding balances

All payment management routes except the Razorpay webhook require authentication and `X-Company-ID`. Monetary values are decimal strings with at most two fractional digits. Payment writes are posted immediately to the double-entry ledger and are immutable.

### Receipts and supplier payments

- `GET /payment-methods?is_active=true&per_page=100` — active payment methods for the selected company. Use each method's returned `value` for the payment record's `payment_method`; do not submit its display label. Each method may include `deposit_account_id` and `deposit_account` (`id`, `code`, `name`) as its suggested account. Configure the suggestion with `PATCH /payment-methods/{id}` and `{"deposit_account_id": 51}`. Defaults include `upi`, `bank_transfer`, `credit_card`, `cheque`, `cash`, and `other`; custom methods use the generated `value` returned by the API.
- `GET /payments` — cursor-paginated payments; optional `direction` (`receipt` or `payment`), `party_id`, `status=posted`, `from_date`, `to_date`, and `per_page` (1–100).
- `GET /payments/{id}` — payment, journal, and invoice allocation details.
- `POST /payments/receipts` — record money received from a customer.
- `POST /payments/payments` — record money paid to a vendor.

Payment list and detail responses include `financial_year_id` as the record ID and a `financial_year` object with `name`, `start_date`, and `end_date` (ISO 8601 timestamps). Display the financial-year name or date range from that object, not `financial_year_id`.

Both write endpoints require an `Idempotency-Key` header (8–100 characters, letters/numbers/`.`/`_`/`:`/`-`). A retry with the same key and payload returns the original payment; reuse with a changed payload returns `409`.

Receipt example:

```json
{
  "financial_year_id": 1,
  "payment_date": "2026-04-03",
  "party_id": 1,
  "account_id": 2,
  "payment_method": "bank_transfer",
  "reference": "BANK-RECEIPT-1",
  "amount": "60.00",
  "allocations": [{ "document_id": 10, "amount": "50.00" }]
}
```

`account_id` must be the numeric ID of an active, non-group asset account (cash/bank) in the selected company. Receipts require an active customer; payments require an active vendor; a `both` party is valid for either direction. The selected financial year must be open, the payment date must fall within it, and that date must not be period-locked.

`allocations` is optional and accepts up to 100 issued invoices for that same party: sales invoices for receipts, purchase invoices for payments. Amounts must be positive, cannot exceed an invoice's outstanding balance, and cannot be allocated before the invoice date. Any amount not allocated immediately remains an advance (`unallocated_amount`). The API returns the payment number, posted journal, allocations, allocated/unallocated totals, and payment status. Document `paid_amount`, `balance`, `payment_mode`, and `paid_on` update in the same transaction as the journal and allocation. Derive the UI payment badge as Paid when balance is zero, Partially Paid when both paid amount and balance are positive, and Unpaid when paid amount is zero.

Payment numbers are gapless per direction and financial year (`RC-{year}-{sequence}` for receipts, `PY-{year}-{sequence}` for vendor payments). Payment records cannot be edited or deleted after posting.

### Allocate an existing advance

Use `POST /payments/{id}/allocations` to apply an existing receipt/payment advance to one or more subsequently issued invoices:

```json
{
  "financial_year_id": 1,
  "allocation_date": "2026-04-04",
  "allocations": [{ "document_id": 10, "amount": "10.00" }]
}
```

The allocation date needs an open financial year and unlocked period. The payment must have enough unallocated value. The endpoint updates invoice balances and creates a separate balanced advance-transfer journal; previous allocation events remain in the payment history.

### Outstanding aging

`GET /payments/outstanding-aging?direction=receivable&as_of_date=2026-04-30&per_page=50` lists outstanding sales invoices; use `direction=payable` for purchase invoices. Optional `party_id` restricts the result to one company party. `as_of_date` defaults to today. Rows include the party, invoice totals, paid amount and balance as of that date, `days_overdue`, and `aging_bucket` (`current`, `1_30`, `31_60`, `61_90`, or `over_90`). The due date is used for aging; if an invoice has no due date, its document date is used. Historic balances include only payment allocation journals posted on or before `as_of_date`. Results use cursor pagination and do not load invoice lines.

### Queued payment reminders

`POST /payments/reminders` returns `202 Accepted` and queues email reminders for up to 100 outstanding issued invoices due on or before the specified date. The date defaults to today and cannot be in the future. Body:

```json
{
  "direction": "receivable",
  "reminder_date": "2026-04-30",
  "limit": 100
}
```

Use `direction=payable` for vendor reminders. Invoices without a party email are skipped. The same invoice is not queued twice on the same reminder date; failed queue jobs may be retried by submitting the same request again. Configure the Laravel mailer and run `php artisan queue:work` so email delivery does not block API requests. The server stores reminder status (`queued`, `sent`, `failed`, or `skipped`); it does not send WhatsApp/SMS messages.

### Razorpay checkout and verified webhook

Razorpay is optional. Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in the server environment. Never expose the secret values to the frontend. Create a checkout order with `POST /payments/razorpay/orders` and an `Idempotency-Key`:

```json
{
  "invoice_id": 10,
  "account_id": 2,
  "amount": "118.00"
}
```

The response contains the public `key_id`, provider `gateway_order_id`, integer `amount_minor` (paise for INR), currency, and status for the Razorpay Checkout client. The invoice must be an issued sales invoice; amount cannot exceed its current outstanding balance when the order is created. If checkout results in a captured payment, Razorpay must POST its event to `POST /payments/razorpay/webhook`. The API verifies `X-Razorpay-Signature` against the exact raw request body using the configured webhook secret. Only a verified `payment.captured` event creates a receipt; duplicate capture events are safe, and the captured amount/currency must match the order. Do not mark an invoice paid based on a browser callback alone.

Use HTTPS in production and configure the Razorpay dashboard webhook URL and secret to match `RAZORPAY_WEBHOOK_SECRET`. Captured payments are assigned to a currently open financial year and unlocked accounting date; configure year/period controls before enabling live checkout.

## 9. Phase 6 inventory, batches, serials, and low-stock alerts

Inventory routes require authentication, `X-Company-ID`, and the `inventory.view` or `inventory.manage` permission. List/report responses use cursor pagination and accept `per_page` from 1 to 100. Quantity values are returned as decimal strings with three fractional digits.

### Stock tracking and document posting

Set `tracking_mode` when creating a product: `none` (default), `batch`, or `serial`. Services must use `none`; all product variants still participate in stock quantity tracking. Product tracking mode cannot change after opening stock or movements have been recorded.

Stock is posted atomically when these documents are issued:

| Document           | Stock effect                                             |
| ------------------ | -------------------------------------------------------- |
| `purchase_invoice` | Adds stock                                               |
| `sales_invoice`    | Removes stock; issuing more than available returns `422` |
| `sales_return`     | Restores stock                                           |
| `purchase_return`  | Removes stock                                            |

Stock movements use the document's warehouse and date. A warehouse is required when an invoice/return contains a product line; service-only documents do not need one. Quotes, orders, delivery challans, credit notes, and debit notes do not post inventory movements. Returns must originate from their corresponding issued invoice. Failed stock validation rolls back the document journal and number assignment.

For batch-tracked products, incoming purchase invoices and sales returns require `batch_number` and `expiry_date` on each line. Outgoing invoices and purchase returns select an existing batch using `batch_number`; an optional expiry date must match. Expired batches cannot be sold, but can still be returned. Read batches and their available quantity with:

`GET /inventory/batches?warehouse_id={id}&variant_id={id}&as_of_date=2026-10-31&available_only=true`

Batch document line example:

```json
{
  "variant_id": 12,
  "quantity": "5.000",
  "unit_price": "100.00",
  "batch_number": "LOT-2026-01",
  "expiry_date": "2027-01-31"
}
```

For serial-tracked products, quantities must be whole units and each line must contain one unique `serial_numbers` entry per unit (up to 100 serialized units per document). Serials must be available in the selected warehouse to sell or return to a supplier. Sales returns must name a serial from their source invoice; issued returns restore it to stock.

```json
{
  "variant_id": 15,
  "quantity": "2.000",
  "unit_price": "250.00",
  "serial_numbers": ["SN-10001", "SN-10002"]
}
```

Read serial availability with `GET /inventory/serials?warehouse_id={id}&variant_id={id}&status=available`. Use the source invoice's line serials when preparing returns.

Opening stock is entered through `POST /warehouses/{warehouseId}/opening-stock`. For batch-tracked products, include `batch_number` and `expiry_date`; for serial-tracked products, include one `serial_numbers` value per whole unit. Opening stock is the ledger baseline and cannot be changed for a variant/warehouse after its first movement.

### Inventory reads and reorder thresholds

- `GET /inventory/stock?warehouse_id={id}&as_of_date=2026-10-31` — quantity by active product variant and warehouse as of a date. Omit `warehouse_id` to paginate all active warehouse balances; optionally filter `variant_id` or prefix `q`.
- `GET /inventory/movements?warehouse_id={id}&variant_id={id}&from_date=2026-04-01&to_date=2026-10-31` — immutable receipt, issue, and return events, with source invoice, unit cost, batch, and serial details.
- `PUT /inventory/reorder-levels` — set thresholds in a bounded batch:

```json
{
  "warehouse_id": 3,
  "items": [{ "variant_id": 12, "reorder_level": "10.000" }]
}
```

- `GET /inventory/reorder-levels?warehouse_id={id}` — read configured thresholds.
- `GET /inventory/low-stock?warehouse_id={id}` — find variants whose on-hand balance is at or below a positive reorder level. Alerts are pull-based; poll this paginated endpoint when opening/refreshing inventory views rather than generating one request per product.

The stock report aggregates opening balances and indexed movement rows in SQL; it does not load document lines to calculate each product balance. Inventory movements include unit-cost snapshots, but Phase 6 does not post inventory-asset/COGS journals or include stock valuation/accounting reports.

## 10. Phase 7 compliance preparation and reports

Compliance endpoints require authentication, `X-Company-ID`, and the `compliance.view` or `compliance.manage` permission. All report requests require `from_date` and `to_date` in `YYYY-MM-DD` format and are limited to 367 calendar days. Reports include issued invoices and returns only, are company-scoped, and use SQL aggregation plus cursor pagination for row-level results.

### GST reports

- `GET /compliance/reports/gstr-1?from_date=2026-04-01&to_date=2026-04-30` — paginated outward invoices and credit/return documents with signed values, recipient GSTIN/category, and period totals.
- `GET /compliance/reports/gstr-3b-summary?from_date=2026-04-01&to_date=2026-04-30` — outward and inward taxable/tax summaries. Input tax is a candidate summary only; eligibility, exemptions, reversals, and statutory set-off are not determined.
- `GET /compliance/reports/hsn-summary?from_date=2026-04-01&to_date=2026-04-30` — outward quantity, taxable value, and tax grouped by HSN/SAC and unit.
- `GET /compliance/reports/purchase-register?from_date=2026-04-01&to_date=2026-04-30` — supplier invoices, debit/return documents, GSTIN, and signed taxable/tax totals for manual GSTR-2B comparison.

Credit notes and returns reduce the report totals. These are preparation summaries, not government-generated filing JSON or a tax filing. The purchase register does not import or reconcile a GSTR-2B file.

### Provider-neutral e-invoice and e-way bill workflow

The audit's IRP/GSP provider is intentionally not selected yet. The prepare endpoints save an immutable, provider-neutral payload snapshot and return `status: "prepared_not_submitted"`. They do **not** call a government portal, generate an IRN/QR code, or issue/cancel an e-way bill. Do not display a prepared record as submitted or filed. When a provider is selected, its authenticated API adapter, sandbox verification, provider responses, cancellation window, and webhook/status handling still need implementation.

Send a unique `Idempotency-Key` (8–100 characters) to prepare data from an issued sales invoice:

`POST /compliance/e-invoices/{documentId}/prepare`

The response contains the canonical payload snapshot and an explicit `not_submitted_provider_not_selected` status. Repeating the same payload is safe; trying to prepare different payload data for an invoice that already has a submission record returns `409`.

Prepare an e-way bill request from an issued sales or purchase invoice:

`POST /compliance/e-way-bills/{documentId}/prepare`

```json
{
  "transport_mode": "road",
  "distance_km": 125,
  "vehicle_number": "MH12AB1234",
  "transporter_id": "GSTIN-OR-TRANS-ID",
  "transporter_name": "Example Transport"
}
```

`vehicle_number` is required for road transport. The request creates only a local payload snapshot. Use `GET /compliance/submissions?type=einvoice&per_page=25` to list preparation records and `GET /compliance/submissions/{submissionId}` to retrieve one. An issued trading document remains immutable; this phase does not attach portal IRNs or perform portal cancellation.

## 11. Phase 8 output and data exchange

Output routes use the selected company, require authentication and company context, and only render or share issued documents. Permission requirements are listed above.

### PDF, email, and WhatsApp

- **Frontend PDF requirement:** generate Tax Invoice, Quote, Proforma, and Journal PDFs in the frontend application. Laravel must not be treated as the PDF layout source for the frontend redesign. Use the API response and seller settings for document data, totals, party details, HSN/SAC codes, billing/shipping addresses, payment status, and branding.
- Use one shared frontend document layout:
  - use API document types `tax_invoice`/`sales_invoice`, `quote`/`sales_quote`, and `proforma`/`sales_proforma`; title the documents `TAX INVOICE`, `QUOTATION`, and `PROFORMA INVOICE`;
  - default the copy label to `ORIGINAL FOR RECIPIENT`; support `DUPLICATE` and `TRIPLICATE`;
  - seller block, logo, document meta, party/billing/shipping columns, items table, totals, payment section, UPI QR, bank details, signature/stamp, notes, terms, page footer, and optional configurable watermark/powered-by logo;
  - show `This is not a tax invoice` below the Proforma title;
  - show `Terms & Conditions` from document-specific terms first, then fall back to `seller-settings.default_terms`; do not let an embedded seller snapshot mask configured seller terms;
  - quotation and proforma PDFs hide payment status and UPI QR; quotations label the date `Valid Until`;
  - show the paid amount, balance, payment mode/date, and payment status only for tax invoices; unpaid invoices show `UNPAID` or `PARTIALLY PAID`;
  - generate the UPI QR locally from the UPI ID and invoice amount; do not send payment details to an external QR service;
  - display line/totals tax as `IGST 18.0%` for inter-state supply or separate `CGST 9.0%` and `SGST 9.0%` values for intra-state supply, using the API-calculated amounts;
  - render amount-in-words from the API when provided, otherwise use Indian amount words, for example `INR Sixteen Thousand, Five Hundred Rupees Only.`;
  - Journal Vouchers have only `Account`, `Debit`, and `Credit` columns, no narration column, and must have equal debit and credit totals before generating the PDF;
  - do not render warehouse, ship-from, discount, SKU, batch, expiry, serial-number, transport, e-way bill, round-off, extra-charge, item-term, billing-period, or tax-inclusive-toggle data.
- `GET /sales/documents/{id}/pdf` and `GET /purchases/documents/{id}/pdf` — existing Laravel PDF compatibility endpoints remain available for issued documents. They are not the source for a new frontend PDF layout. Draft or cross-company documents are not rendered. Configure the private invoice-PDF storage disk on every API host.
- `POST /sales/documents/{id}/email` or `POST /purchases/documents/{id}/email` — existing manual document email route. It queues an email with the PDF attachment. Uses the party email by default; optional JSON body `{ "email": "accounts@example.com" }` overrides it. Send an `Idempotency-Key` header (8–100 allowed characters). The response is `202` with a queued delivery record.
- `POST /sales/documents/{id}/resend-email` — admin resend route for an issued original tax invoice. This is a separate delivery attempt and does not change the invoice or its accounting entry.
- `GET /sales/documents/{id}/whatsapp-share` — returns a `wa.me` URL with a prefilled invoice number, total, and balance. The party phone is used by default; pass `?phone=919876543210` to override. This only opens WhatsApp through the returned link; it does not send a message or require a WhatsApp Business API.

Automatic email behavior applies only when an original `sales_invoice` is issued:

- the customer email is sent when it is valid;
- admin email is sent to `ADMIN_EMAIL`;
- customer email is skipped with a warning log if the customer has no valid email;
- both attempts are attached to `email_logs`;
- the invoice's `notification_sent_at` prevents a re-save/repeated issue request from firing again;
- queued emails use three retries and backoff;
- no automatic invoice email is sent for quotes, proformas, or journals.

### CSV and Excel import/export

CSV and `.xlsx` files are supported for party and product exchange. Exports are company-scoped and streamed; imports accept uploads up to 2 MB and 500 rows. XLSX workbooks are also limited to 10 MB uncompressed and only the first worksheet is read. The entire file is validated before any rows are written, and an invalid row rejects the complete import with row-level `422` errors. Exported spreadsheet text is escaped when it begins with a formula character.

- `GET /data-exchange/export/parties.csv` or `GET /data-exchange/export/parties.xlsx` — export parties for the selected company.
- `POST /data-exchange/import/parties` — multipart form-data field `file` (`.csv` or `.xlsx`); exact column header:

```csv
type,display_name,legal_name,gstin,email,phone,state_code
customer,Example Customer,Example Customer Pvt Ltd,27AAPFU0939F1ZV,accounts@example.com,919876543210,27
```

- `GET /data-exchange/export/products.csv` or `GET /data-exchange/export/products.xlsx` — export product masters and company-local reference IDs.
- `POST /data-exchange/import/products` — multipart form-data field `file` (`.csv` or `.xlsx`); use the company-local `unit_id`, `hsn_sac_code_id`, and `tax_rate_id` from the export/reference APIs. Exact column header:

```csv
type,name,sku,description,unit_id,hsn_sac_code_id,tax_rate_id,tracking_mode
product,Example Item,ITEM-001,Sample item,1,1,1,none
```

Product import creates a default variant. Services must use `tracking_mode=none`; IDs from another company are rejected. Imports create new records and do not update/merge existing records.

### Delivery status

- `GET /sales/documents/{id}/shares` and `GET /purchases/documents/{id}/shares` — return cursor-paginated delivery records with `queued`, `sent`, or `failed` status. The email-send endpoint returns a delivery ID immediately; poll this endpoint to refresh its status.

### Tally voucher export

`GET /data-exchange/export/tally.xml?from_date=2026-04-01&to_date=2026-04-30` streams posted vouchers backed by issued invoices/returns as Tally XML. The export is read-only, scoped to the selected company, limited to 367 calendar days, and includes the accounts and debit/credit amounts from the posted accounting journal. Review ledger-name and voucher-type mappings in a Tally test company before importing; this does not connect to or write into Tally.

Shopify/WooCommerce synchronization is optional in the audit and is not included in this phase; no storefront credentials, product mapping, or order-sync rules were supplied. The existing Sanctum REST API remains the supported integration surface.

## 12. Phase 9 hardening

Hardening is enforced by the API; frontend checks are additional UX, not a replacement for server controls.

- **Tenant-aware rate limits:** requests with `X-Company-ID` are limited to 120 per minute per user/company and 600 total per minute per user. Authenticated requests without a company context are limited to 120 per minute; unauthenticated requests are limited to 120 per IP. Login/registration remain at six per minute. Respect `429` and `Retry-After`, and do not automatically retry writes.
- **Private API responses:** API responses default to `Cache-Control: private, no-store`; the three master-data list/detail endpoints use private conditional ETag revalidation only. Do not store authenticated response bodies in a shared browser, proxy, or service-worker cache. If the frontend uses an in-memory query cache, include the selected company ID in each key and clear company data on company switch and logout.
- **Conditional masters:** Keep each master endpoint's ETag with its company-scoped query entry, send `If-None-Match` on refresh, and retain the existing data on `304`. Treat create/update/delete as invalidating the affected entry; never reuse one company's ETag for another company.
- **Report and PDF caching:** Compliance report results are cached server-side for up to five minutes, separately per company, report, period, and cursor; issuing an invoice/return invalidates that company's report cache. Issued-invoice PDFs are generated on first request and reused from private storage. Continue treating report totals and PDFs as sensitive company data; these API responses remain `no-store`.
- **Security and diagnostics:** API responses include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and a generated `X-Request-ID`. Include that ID in support reports. Do not send tokens in URLs or include tokens, passwords, or financial payloads in client logs.
- **Query and server load:** development and test environments throw on accidental lazy-loaded relations so missing eager loads are found before deployment. Keep lists paginated (`per_page` max 100), use bounded report periods, and let queued email/payment tasks finish in workers rather than retrying them rapidly from the UI.
- **Deployment boundary:** TLS, request-body limits, response compression, Redis-backed cache/session/queue stores, and worker supervision are deployment responsibilities. Production must set `APP_DEBUG=false`; the API does not expose a diagnostic endpoint containing environment or infrastructure details.

## 13. End-to-end data handoff

Use the API response IDs as the foreign-key values in later requests; do not hardcode the sample IDs in this guide.

1. **Session and tenant context:** login/register -> save `access_token` and selected `company.id` -> attach `Authorization` and `X-Company-ID`.
2. **Form reference data:** call `/gst/states`, `/masters/units`, `/masters/hsn-sac-codes`, and `/masters/tax-rates` as required. Use each option's `id` in later forms and the state `code` as the state value.
3. **Product setup:** choose `unit_id`; choose the HSN record whose `type` matches product/service; optionally choose `tax_rate_id`; create product -> retain `product.id` and the default `variants[].id`.
4. **Party setup:** create/update a party with billing and/or shipping addresses. Keep its `id` for subsequent party detail/edit screens.
5. **Pricing:** create a price list and use product variant IDs as `items[].variant_id`; alternatively post them later to `/price-lists/{id}/items`. Fetch item rows from that paginated route.
6. **Warehouse stock:** create a warehouse (and optional branch) -> post `variant_id` values for active product variants with quantity/cost -> refresh the opening-stock list.
7. **Mutations:** after create/update, use the returned `data` object to refresh local state; after `204`, remove the row locally or refresh its page. For an upsert response that returns a paginator, refresh the affected list/page.
8. **Sales and purchases:** create an invoice draft from a selected party, financial year, product variant, and tax master; issue it only after review. Use the returned document totals and journal link in the detail view. Convert an issued invoice to a return/credit/debit note rather than editing or cancelling its posted accounting entry.
9. **Payments:** record a receipt/payment against issued invoices; keep any remainder as an advance and allocate it later. Refresh the invoice's `paid_amount`/`balance`, payment history, and aging report from the API after successful posting.

Suggested frontend query/cache keys should include the selected company ID, for example `["products", companyId, filters, page]`; clear or replace company-scoped cached data when the user switches companies or logs out. Debounce prefix-search input and wait until it has at least two characters before sending `q`. Avoid issuing a request for every keystroke.

## 14. Roles and UI access

The API enforces permissions even if the UI hides controls. Use the company-specific `role` and `permissions` returned in login or `/auth/me` for UI gating, and handle `403` responses. `GET /permissions` is only the global permission catalogue, not the caller's effective permissions.

| Role         | Company data                                                                                                                                                                                                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `owner`      | Read/manage company, members, branches, financial years, masters, Phase 2 records, accounts, journals, sales/purchases, payments, inventory, compliance, document output, data import/export, reminders, period locks, and audit history                                                |
| `admin`      | Same management permissions as owner; the final owner cannot be removed/demoted if it would leave the company without an owner                                                                                                                                                          |
| `accountant` | Read company, branches, financial years, masters, Phase 2 records, accounts, journals, sales/purchases, payments, inventory, compliance, document output, data exports, and reports; can manage accounting, payments, inventory, compliance, document email, data import, and reminders |
| `viewer`     | Read company, branches, financial years, masters, Phase 2 records, accounts, journals, sales/purchases, payments, inventory, compliance, PDFs, WhatsApp share links, and data exports; no write permissions or audit-history access                                                     |

`POST /auth/password/change` lets a signed-in user change their password. Company administrators with `members.manage` can call `POST /members/{userId}/password/reset` to issue a temporary password and set `must_change_password`. There is no self-service "Forgot password" endpoint or public password-reset token flow. The current registration password rule is at least eight characters with uppercase and lowercase letters, numbers, and symbols; login accepts the existing password and does not expose a separate policy description endpoint.

## 15. Recommended frontend flow

1. Register or log in, then keep the returned token according to the frontend's security policy.
2. Load `/auth/me`; let the user select a company if they belong to multiple.
3. For the selected company, load required reference data (states, units, HSN/SAC codes, tax rates) and paginated lists as the user visits screens.
4. Create masters before products that reference them; create products/variants before price list items and opening stock.
5. On submit, show server validation errors next to fields and keep entered values.
6. On logout, call `/auth/logout` and clear the client session.
7. For payment screens, show current invoice balance before allocation, send a unique idempotency key per payment action, and display posted/unallocated balances from the response. Use the queued reminder endpoint for email reminders rather than sending emails from the browser.
8. For inventory screens, load a warehouse's stock page and reorder alerts on demand. Fetch available batches/serials only when the selected variant needs them; issue stock-affecting invoices only after showing the server's available quantity and preserve `422` field errors.
9. For compliance screens, request reports only for the selected date range and show that GSTR-3B values are estimates. Show compliance payloads as "prepared, not submitted" until a configured provider actually confirms an IRN/e-way bill.
10. For output, open authenticated PDF routes with the bearer token; show email delivery as queued until its status is `sent` by polling the document `/shares` endpoint; treat WhatsApp as a user-initiated external link. For CSV/XLSX imports, keep the selected file and display row errors from `422` without assuming partial imports.
11. For GST documents, load `/company/seller-settings`, the party, seller state, place of supply, and document response before rendering the frontend PDF. Keep the frontend PDF layout shared across Tax Invoice, Quotation, Proforma, and Journal Voucher. Generate JS PDFs client-side; do not wait for a Laravel PDF layout endpoint.

The importable Phase 2 request sequence for Postman is in [the Phase 2 collection](postman/phase2-masters.postman_collection.json); Phase 3 requests are in [the Phase 3 collection](postman/phase3-accounting.postman_collection.json), Phase 4 requests are in [the Phase 4 collection](postman/phase4-sales-purchases.postman_collection.json), Phase 5 requests are in [the Phase 5 collection](postman/phase5-payments.postman_collection.json), Phase 6 requests are in [the Phase 6 collection](postman/phase6-inventory.postman_collection.json), Phase 7 requests are in [the Phase 7 collection](postman/phase7-compliance.postman_collection.json), and Phase 8 outputs can be tested using the API endpoints above and the [Phase 8 collection](postman/phase8-output-integrations.postman_collection.json). See [README.md](README.md) for running the Laravel API.

## 16. Comparison gaps and contract decisions

This section reconciles the frontend/API comparison with the code currently in this repository. “Current” describes implemented behavior; “needed/proposed” is a backend contract or deployment decision, not a feature the frontend can call today. The backend owner should confirm any different contract and update this guide when it ships.

### Revised comparison status and implementation priority

Several authentication contracts have shipped since the earlier comparison. Remaining work includes production policy and deployment decisions; this section distinguishes those from implemented behavior:

1. **Production account provisioning policy:** Production registration/bootstrap policy remains to be decided.
2. **Permission-error contract:** company memberships include a role and effective permission names in login and `/auth/me`. The frontend can use these for UI gating, while the API remains authoritative for access checks.
3. **Remaining security/audit work:** audit failed logins and the required authentication/security events, and verify or correct the append-only/hash-chain claims.
4. **Machine-readable errors:** standardize stable error `code` and body `request_id`; until then, read `X-Request-ID` from the response header and ignore undocumented error codes.

Items 8–15 remain tracked below. Document lifecycle guidance is `draft`, `issued`, `cancelled`; journal lifecycle guidance is `draft`, `posted`.

### P0: authentication and security gates

1. **Last login — returned.** Login returns the previous successful login's `last_login_at` and `last_login_ip` (both nullable); `/auth/me` returns the current most recent successful login values. Timestamps are ISO 8601 UTC strings.

2. **Membership permissions — returned.** Login and `/auth/me` include `role` and effective `permissions` on each company entry. `/permissions` remains a global catalogue; use the per-company values to represent that user's grants.

3. **Token lifetime/revocation — expiry and logout revocation implemented.** Login returns `expires_at`; logout revokes the current token, which is rejected with `401` afterward. The default absolute lifetime is 12 hours and idle lifetime is 30 minutes, configurable through `AUTH_TOKEN_ABSOLUTE_HOURS` and `AUTH_TOKEN_IDLE_MINUTES`. Newly granted company/permission scope may require signing in again.

4. **Machine-readable errors — not standardized.** Current errors vary: validation commonly returns `{ message, errors }`, while some login and conflict responses return only `{ message }`. `X-Request-ID` is added as a response header; the API does not add a stable `code` or `request_id` field to every error body. Send `Accept: application/json`, read the request ID from the header, and ignore undocumented error codes. A future contract should define stable codes (for example `auth.invalid_credentials`, `auth.token_expired`, `period_locked`, `rate_limited`) and include `request_id` in every API error body, including JSON 404s and unhandled errors.

6. **Registration/invitations — production policy unresolved.** `/auth/register` is public and provisions a user, company, owner membership, and token. Invitations are available for existing users, and accepted invitations require a password change. Backend/operations must decide how to disable or protect registration in production and how the first administrator is provisioned.

7. **Login protection/audit integrity — partly implemented.** Login/register are throttled at six requests per minute, and failed sign-in attempts increment a per-account counter with account lockout after the configured threshold. Administrators are exempt from lockout. Login success, login failure, logout, password changes, token revocation, and account lockout are audited. The `/audit-logs` endpoint reads records scoped to the selected company; successful login is recorded without a company ID and therefore is not part of that company list. The audit table includes previous-hash and chain-hash fields, and database triggers prohibit updates/deletes on SQLite and MySQL; backend/security owners should still verify chain guarantees and define retention and operational verification.

### P1: product and API contracts

8. **Password management — password change and admin reset implemented; self-service reset unresolved.** `POST /auth/password/change` requires `current_password`, `password`, and `password_confirmation`; the new password must be at least eight characters with uppercase and lowercase letters, numbers, and symbols. The current token remains active and other tokens are revoked. `POST /members/{userId}/password/reset`, available with `members.manage`, generates a temporary password, forces the next password change, revokes the member's tokens, and emails the temporary password. Do not build a self-service forgotten-password flow until a reset-request/confirmation contract is implemented.

9. **OpenAPI — a repository spec and `/api/v1/openapi.json` route are present.** The frontend can retrieve or inspect `resources/openapi.json`, but confirm it remains synchronized with route changes and covers companies, masters, parties, nullable fields, enums, pagination, and the agreed error schema. Do not assume generated client types exist unless this specification is explicitly used by a build step.

10. **Maker-checker — UI workflow not implemented.** The server may return `approval.view`, `approval.review`, and `payment.release` permissions; the frontend recognizes these grants but does not yet expose approval or payment-release actions. Current company roles are `owner`, `admin`, `accountant`, and `viewer`. Trading documents use `draft`, `issued`, and `cancelled`; journals use `draft` and `posted`. Backend/product owners must define approval states and allowed transitions before the frontend builds approval actions.

11. **Legal entities/GSTIN mapping — no separate entity layer.** The current schema exposes a company with one optional GSTIN and branches with optional GSTINs; there is no legal-entity table or entity selector in the API. Backend/product owners must confirm whether company means tenant, legal entity, or another grouping and how multiple GSTIN registrations map to companies/branches before a multi-entity UI is designed.

12. **Deployment boundary — partly documented, partly unresolved.** The API adds security headers and a request ID to API responses; this does not establish headers for the SPA HTML. SPA/API same-origin hosting through Nginx is a deployment choice, not guaranteed by this API; if origins differ, configure an explicit CORS allow-list. Deployment must confirm TLS/internal-CA arrangements, `APP_DEBUG=false`, and suitable CSP/HSTS/frame/content-type/referrer/permissions headers on the SPA itself. Sales and purchase PDF routes are authenticated, company-scoped routes requiring bearer and company headers; the frontend can download them as blobs. Export routes are similarly authenticated and company-scoped.

### P2: before go-live or later phases

13. **Session visibility — bearer-token session controls implemented.** Authenticated clients can list sessions and revoke a selected session or all other sessions; login is also subject to a configurable concurrent-session limit. Sanctum bearer-token behavior is the supported client contract; cookie-based stateful SPA authentication is not documented. Any switch to HttpOnly cookies requires a backend contract update.

14. **Dashboard/reconciliation — not implemented.** There are no dashboard aggregate or reconciliation-exception routes in the current API. The frontend should not expect receivables, payables, cash-position, collections, overdue, GST-liability, pending-approval, or reconciliation summaries from a dashboard endpoint. Those aggregates, company-specific cache behavior, and delivery phase need backend/product planning.

15. **Document status vocabulary — current lifecycle confirmed, approval lifecycle unresolved.** The trading-document API supports `draft`, `issued`, and `cancelled`; lifecycle actions include issue, convert, and cancel, with issued accounting entries treated as posted records. It does not expose `approved` or a maker-checker approval state. Use the current values for existing screens; do not use “approved” or “posted” as trading-document status values unless a later contract explicitly adds them.

### Items for backend confirmation

- Provide a verified JSON sample for a user who belongs to two companies and confirm the account-bootstrap process.
- Confirm token revocation behavior after role or membership changes and finalize the stable API error-code contract.
- Confirm production registration/bootstrap policy, admin-driven invites and password lifecycle, audit-chain guarantees, and whether authentication events will appear in company audit views.
- Confirm legal-entity/GSTIN mapping, approval/status vocabulary, OpenAPI publication timing, and deployment ownership for SPA headers, TLS, origin/CORS, and private exports.
- **Postman handoff:** the eight collection JSON files are present in this repository under `postman/`. Share these repository files with the frontend team along with a sanitized Postman environment; do not include `.env` files, live bearer tokens, or production credentials.

### Postman collections

The following checked-in collections are the API request examples to hand off to the frontend team:

- [Phase 1 — Foundation](postman/phase1-foundation.postman_collection.json)
- [Phase 2 — Masters](postman/phase2-masters.postman_collection.json)
- [Phase 3 — Accounting](postman/phase3-accounting.postman_collection.json)
- [Phase 4 — Sales and purchases](postman/phase4-sales-purchases.postman_collection.json)
- [Phase 5 — Payments](postman/phase5-payments.postman_collection.json)
- [Phase 6 — Inventory](postman/phase6-inventory.postman_collection.json)
- [Phase 7 — Compliance](postman/phase7-compliance.postman_collection.json)
- [Phase 8 — Output and integrations](postman/phase8-output-integrations.postman_collection.json)

Provide a sanitized Postman environment separately. Never distribute `.env` files, production credentials, or live bearer tokens with the collections.


