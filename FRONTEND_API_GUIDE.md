# Frontend API Integration Guide

**Guide version:** 1.8 | **Last updated:** 2026-11-27

This guide describes the existing Laravel API so the frontend can build screens against the implemented behavior. It is an API integration guide, not a UI design specification. The server is the source of truth for validation, permissions, and company access. Section 15 records current comparison items and outstanding backend/business decisions; proposed contracts there are not available API behavior.

## API changes made in audit phases

- **Phase 2:** Company-scoped bearer tokens must include the selected company ability. After creating a company, sign in again before sending its ID in `X-Company-ID`. A payment requiring approval returns `202 Accepted` with a pending approval request; it is not posted until a different authorized user approves it. A payment posted immediately returns `201 Created`; an idempotent replay returns `200 OK`.
- **Phase 2 operations:** `APP_ENV=production` requires `APP_DEBUG=false`. The admin seeder reads `ADMIN_SEED_PASSWORD`; seeded administrators must change the password. Login lockout applies to administrators and other accounts equally.
- **Phase 2 product contract clarification:** `POST /products` does not accept `type`, `sku`, or a caller-provided `variants` array. Use the supported request fields documented in Section 5. Creation requires `item_name` or `name`; partial updates may omit both. Updates persist company-scoped `unit_id` and `hsn_sac_code_id` values (the unit must be active). No route was renamed and no response envelope was changed.
- **Receipt payment allocations:** Receipt and vendor payment requests include the amount for each selected invoice in the create request. There is no follow-up allocation request.
- **Phase 3 approval policy:** When `auth.approval_required` is true, only accountants submit vendor payments, journal posts, and non-invoice sales/purchase document issues for approval. Super admins and admins issue/post/pay directly; sales invoices and receipt vouchers are direct for every role. Super admins and admins can review approval requests. `GET /company` and its `PUT/PATCH` endpoint include `allow_self_approval` (default `false`); only a super admin may update it.
- **Phase 4 P4-01 member authorization:** Admins cannot grant the super-admin role, modify/remove super admins, or reset super-admin passwords. Super-admin grants/changes/removals require JSON `current_password`; failed confirmation returns generic `422`, shares the account lockout counter with login, and does not accept a password in query parameters or headers. The final super admin cannot be removed or demoted. No route or response envelope changed.
- **Phase 4 P4-02 invoice images:** Company image paths must use `companies/{companyId}/...` or `/storage/companies/{companyId}/...`, point to an existing PNG/JPG/GIF/WebP file, and match the file's MIME type. Paths outside the selected company's storage root, remote URLs, SVG, traversal, and extension/MIME mismatches are rejected. Invoice PDFs read only validated images and disable remote fetching. Existing legacy path values may no longer render; no migration has been run.
- **Phase 4 P4-04 rate limiting:** Sensitive action groups have independent configurable limits; exhausting exports does not consume the finance-write bucket. A `429` response uses the standard JSON error shape and includes `Retry-After` seconds, without exposing configured limits or limiter keys. Debounce GST lookups and polling, wait for the header before retrying, and never automatically replay writes. Proxy trust is opt-in through `TRUSTED_PROXIES`; it defaults to empty and must contain only explicitly verified proxy IP/CIDR values.
- **Phase 4 P4-03 party data (committed as `f8f9a0a`; migration tested in SQLite `:memory:`):** Party create/update accepts `tax_id` plus `tax_id_type`; supported types are `GSTIN`, `VAT`, `EIN`, `TRN`, `ABN`, and `other`. GSTIN/state checks apply only to Indian parties. Addresses accept ISO alpha-2 `country` and free-form `region`; missing country defaults to `IN`. Phone input is validated for the billing country (then shipping country, then India) when created or changed and responses include server-computed, read-only `phone_e164`. Postal codes use country-specific validation for IN/US/GB/CA/AU and a conservative generic character/length check elsewhere. Party create/detail/update responses add `tax_id`, `tax_id_type`, and `phone_e164`; address records add `region` (country was already returned). Party CSV/XLSX exports require the existing `data_exchange.view` permission; imports require `data_exchange.manage`. The legacy seven-column import header remains accepted unchanged. New `tax_id`, `tax_id_type`, `billing_address`, and `shipping_address` columns are optional; addresses are JSON objects. Malformed JSON fails its row with the row number and column in the validation error, and no rows are imported if any row fails. Exported spreadsheet text neutralizes formula-like and tab/CR prefixes; imports reverse the export escape for round-trip compatibility. The migration passed its `up()`/`down()` regression only in SQLite `:memory:`; no configured local or production database was migrated.
- **Phase 4 P4-06 legal-entity GSTIN uniqueness (committed as `a741628`):** GSTIN format validation remains unchanged. Legal-entity GSTINs are unique within the selected company; the same GSTIN may be used by a different company. Duplicate values within one company return `422`. Migration `2026_11_27_000007_scope_legal_entity_gstin_uniqueness.php` replaces the legacy global unique index with `(company_id, gstin)`; rollback safely refuses while the same GSTIN exists in multiple companies. No route or response shape changes.

| Endpoint | Before (approvals enabled) | After (approvals enabled) |
|---|---|---|
| `GET /company`; `PATCH /company` | No `allow_self_approval` field. | `GET` adds a boolean `allow_self_approval` (default `false`). `PATCH` accepts `{ "allow_self_approval": true }`; response remains `{ "data": <company> }` with the field. Only a super admin may submit it; others receive `403`. |
| `POST /payments/payments` | Owner/admin could post immediately: `201` `{ "data": <Payment detail>, "idempotent_replay": false }`. Other authorized roles already received the pending response. | Accountants receive `202` `{ "data": <ApprovalRequest>, "approval_required": true, "idempotent_replay": false }`; super admins and admins post immediately with `201`. Replays with the same key/body remain `200`. |
| `POST /sales/documents/{id}/issue`; `POST /purchases/documents/{id}/issue` | Owner/admin could issue immediately: `200` `{ "data": <issued document> }`. Other authorized roles already received `202` with the draft and approval request. | Sales invoices issue immediately with `200`. Accountants receive `202` for other sales/purchase documents; they remain draft until approved. Super admins and admins issue directly with `200`. |
| `POST /journals/{id}/post` | Posted immediately with `200` `{ "data": <posted journal> }`. | Accountants receive `202` `{ "data": <draft journal>, "approval": <ApprovalRequest> }`; the journal stays draft until approved. Super admins and admins post immediately with `200`. |

With `auth.approval_required=false`, payment and non-invoice document issue behavior/statuses remain unchanged. Sales invoices and receipt vouchers do not require approval in either mode. No route was added or renamed.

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
- For boolean fields and filters, send JSON `true`/`false`; the API also accepts case-insensitive `"true"`/`"false"` and `"1"`/`"0"` for known boolean fields. An omitted filter does not filter results; `is_active=true` returns active rows and `is_active=false` returns inactive rows. Other values remain validation errors rather than silently becoming false.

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

When downloading or emailing a sales invoice, generate the PDF in the frontend and submit it to `POST /api/v1/documents/pdf-upload` as company-scoped multipart form data. This keeps the emailed attachment identical to the invoice print preview; do not use the Laravel-generated sales document email PDF for this flow. Send `file` (the PDF, using `invoice.pdf`, `receipt.pdf`, or `journal-voucher.pdf`), `document_type` (`invoice`, `receipt`, or `journal_voucher`), and `document_id`. The browser-generated PDF blob is also used for the local download, so the uploaded file matches the downloaded file. The request uses the normal authenticated company headers; do not set `Content-Type` manually. A successful response includes `data.id` and `data.email_sent`. If `email_sent` is false, report “PDF uploaded; no email was sent because no recipient is available”; this is a successful upload. The backend emails the uploaded PDF when the party has a saved recipient. An optional `email` field may be sent only as a recipient fallback when the party has no saved email.

List saved PDFs using the corresponding company-scoped route:

- Sales invoice: `GET /api/v1/invoices/{id}/documents`
- Purchase invoice: `GET /api/v1/purchases/documents/{id}/documents`
- Receipt: `GET /api/v1/payments/{id}/documents`
- Journal voucher: `GET /api/v1/journals/{id}/documents`

Download a listed file with `GET /api/v1/documents/{documentId}/download`.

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

Use the returned token and company ID in subsequent requests. Passwords must be at least eight characters with uppercase and lowercase letters, numbers, and symbols. The route is public and throttled, but the handler returns `403` when `AUTH_SELF_REGISTRATION_ENABLED=false`; the config default is disabled in production and enabled otherwise. Production bootstrap policy and first-admin provisioning remain deployment decisions. Do not treat this endpoint as an approved-user invitation flow.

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

When a user has several companies, provide a company selector. Changing company should update the selected ID and reload all company-scoped data. `POST /companies` automatically gives the creator an owner membership, but it does not expand an already-issued scoped token. A token issued before that membership receives `403` for company-scoped requests to the new company; sign in again to obtain a token with that company's ability before sending its ID in `X-Company-ID`.
Company membership and role permissions are checked from the database for each request, and users without membership remain unable to access a company. The token's company ability is an additional boundary: switching `X-Company-ID` to a company not granted to that token is denied even when the user has membership. `/auth/me` and `/companies` remain available to refresh the company selector; after creating a company, re-authenticate before loading its scoped resources. Use `expires_at` to display the token's absolute expiration; do not infer it from client-side timers.

### Company branding and invoice settings

Company basics are available through `GET/PATCH /company`. GST document configuration also uses:

- `GET /company/seller-settings`
- `PUT/PATCH /company/seller-settings`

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
  "logo_path": "/storage/companies/42/logo.png",
  "logo_data_uri": "data:image/png;base64,<base64-logo-data>",
  "signature_stamp_path": "companies/42/signature.png",
  "upi_qr_code_path": "companies/42/upi-qr.png",
  "upi_qr_code_data_uri": "data:image/png;base64,<base64-scanner-data>",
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
  "powered_by_logo_path": "/storage/companies/42/powered-by.png",
  "powered_by_logo_data_uri": "data:image/png;base64,<base64-powered-by-logo>"
}
```

The Company Settings Payment details form maps Account name to `account_holder`, Account number to `account_number`, Bank name to `bank_name`, IFSC to `ifsc`, Branch to `branch`, and UPI ID to `upi_id`. It updates these values with `PUT /company/seller-settings`; the UPI QR image is uploaded or removed separately, and its existing path is retained when saving bank details.

For seller-image previews, fetch `GET /company/seller-settings` and use `logo_data_uri`, `signature_data_uri`, `upi_qr_code_data_uri`, and `powered_by_logo_data_uri` as the image `src` values. These base64 data URLs are embedded in the JSON response, so the browser does not need to fetch images from the backend origin; they are `null` when the configured file is missing or invalid. Do not use the corresponding `*_path` values as browser image sources when rendering across origins. The company logo is not legal-entity-specific; invoice PDFs omit it when the document's legal entity has no entity logo. The single-entity compatibility exception is not implemented and awaits approval.

Upload seller images with `POST /company/seller-settings/images` using `multipart/form-data` fields `image_type` (`logo`, `signature`, `upi_qr_code`, or `powered_by_logo`) and `image` (the file). The endpoint requires `company.manage`, stores the image under the selected company's public storage directory, updates that setting, and returns the complete seller-settings payload under `data`, including the corresponding data URI. Uploads accept JPEG, PNG, GIF, and WebP images up to 5 MB; SVG and other file types are rejected. The generated `*_path` remains the persisted setting value; use its `*_data_uri` for browser previews and client-generated PDFs.

For path-based updates, image paths must be relative to `companies/{companyId}/...` or use the display form `/storage/companies/{companyId}/...`; they must resolve to a file inside that company's public-storage directory and have matching PNG, JPG, GIF, or WebP extensions and MIME types. The display form is served as a public static file through the `public/storage` symlink and web server configuration; it is not an API upload/download endpoint. Do not send a URL, absolute path, `..` segment, encoded path segment, backslash, SVG, or another company's ID. Remote URL values are metadata only and are not fetched or embedded by the backend.

Download invoice PDFs and CSV/XLSX/Tally exports through the documented authenticated sales/purchase PDF and data-exchange API endpoints. These endpoints return the file directly; the frontend should not rely on generic local-storage URLs for file downloads.

`PUT/PATCH /company/seller-settings` accepts `logo_path`, `signature_stamp_path`, `upi_id`, `bank_name`, `account_holder`, `account_number`, `ifsc`, `branch`, `upi_qr_code_path`, `default_notes`, `default_terms`, `watermark_text`, `powered_by_logo_path`, and `powered_by_url`. These are optional nullable strings except `powered_by_url`, which must be an HTTP/HTTPS URL of at most 255 characters with no embedded credentials. Path fields are validated against the selected company and existing file. Use the image upload endpoint for multipart file uploads. Company create/update and registration use the same path convention, with newly registered/created company paths checked against the server-assigned company ID.

Company create/update accepts `company_code`, `pan`, and `website` as well as the profile and banking fields listed in the foundation table. `company_code` is profile metadata and is not included in the document-number formats.

The company response includes `allow_self_approval` as a boolean (new field; defaults to `false`). A super admin can change it with `PATCH /company`:

```json
{ "allow_self_approval": true }
```

The update returns the existing `{ "data": <company> }` envelope with the new boolean field. A non-super-admin who submits this field receives `403`; the field is audit-logged with its previous and new values. Approval requests are initiated by accountants; admins and super admins can review them.

### Route access and permission gates

Routes below are relative to `/api/v1`; methods and middleware were checked against `php artisan route:list --json`. “Company” means send a bearer token and `X-Company-ID`. Company routes also run `EnsureCompanyAccess` and the named `CompanyPermissionMiddleware`; routes use permission middleware rather than route-level role middleware.

| Method and route | Access / additional middleware | Permission |
| --- | --- | --- |
| `GET /openapi.json`; `GET /gst/states`; `POST /gst/validate-gstin`; `POST /gst/fetch-details` | Public | None |
| `POST /auth/register`; `POST /auth/login`; `POST /auth/invitations/accept` | Public; `throttle:6,1` | None |
| `GET /auth/me`; `POST /auth/logout`; `POST /auth/password/change`; `GET /auth/sessions`; `DELETE /auth/sessions`; `DELETE /auth/sessions/{tokenId}` | Bearer; `auth:sanctum`, token lifetime and password-change middleware | Authenticated user |
| `GET /companies`; `POST /companies`; `GET /permissions` | Bearer; `auth:sanctum`, token lifetime and password-change middleware | Authenticated user |
| `GET /company`; `GET /company/seller-settings`; `GET /payment-methods`; `GET /payment-methods/{paymentMethod}`; `GET /legal-entities`; `GET /legal-entities/{legal_entity}` | Company | `company.view` |
| `POST /payment-methods`; `PUT/PATCH /payment-methods/{paymentMethod}`; `DELETE /payment-methods/{paymentMethod}`; `POST /legal-entities`; `PUT/PATCH /legal-entities/{legal_entity}`; `DELETE /legal-entities/{legal_entity}` | Company | `company.manage` |
| `PUT/PATCH /company`; `PUT/PATCH /company/seller-settings` | Company | `company.manage` |
| `GET /roles`; `GET /members` | Company | `members.view` |
| `POST /members`; `POST /members/invitations`; `PUT /members/{userId}`; `DELETE /members/{userId}`; `POST /members/{userId}/password/reset` | Company | `members.manage` |
| `GET /branches`; `GET /branches/{branch}` | Company | `branch.view` |
| `POST /branches`; `PUT/PATCH /branches/{branch}`; `DELETE /branches/{branch}` | Company | `branch.manage` |
| `GET /financial-years`; `GET /financial-years/{financial_year}` | Company | `financial_year.view` |
| `POST /financial-years`; `PUT/PATCH /financial-years/{financial_year}`; `DELETE /financial-years/{financial_year}` | Company | `financial_year.manage` |
| `GET /masters/units`; `GET /masters/hsn-sac-codes`; `GET /masters/tax-rates`; `GET /masters/units/{id}`; `GET /masters/hsn-sac-codes/{id}`; `GET /masters/tax-rates/{id}` | Company | `master.view` |
| `POST /masters/units`; `POST /masters/hsn-sac-codes`; `POST /masters/tax-rates`; `PUT/PATCH/DELETE /masters/units/{id}`; `PUT/PATCH/DELETE /masters/hsn-sac-codes/{id}`; `PUT/PATCH/DELETE /masters/tax-rates/{id}` | Company | `master.manage` |
| `GET /audit-logs` | Company | `audit.view` |
| `GET /parties`; `GET /parties/{party}` | Company | `party.view` |
| `POST /parties`; `PUT/PATCH /parties/{party}`; `DELETE /parties/{party}` | Company | `party.manage` |
| `DELETE /customers/{customer}`; `DELETE /vendors/{vendor}` | Company | `party.manage` |
| `GET /products`; `GET /products/{product}` | Company | `product.view` |
| `POST /products`; `PUT/PATCH /products/{product}`; `DELETE /products/{product}` | Company | `product.manage` |
| `GET /price-lists`; `GET /price-lists/{price_list}`; `GET /price-lists/{priceList}/items` | Company | `price_list.view` |
| `POST /price-lists`; `PUT/PATCH /price-lists/{price_list}`; `DELETE /price-lists/{price_list}`; `POST /price-lists/{priceList}/items` | Company | `price_list.manage` |
| `GET /accounts`; `GET /accounts/{account}`; `GET /accounts/{account}/ledger`; `GET /journals`; `GET /journals/{journal}` | Company | `accounting.view` |
| `POST /accounts`; `PUT/PATCH /accounts/{account}`; `DELETE /accounts/{account}`; `POST /journals`; `PUT/PATCH /journals/{journal}`; `DELETE /journals/{journal}`; `POST /journals/{journal}/post`; `PUT/PATCH /accounting/document-mappings` | Company | `accounting.manage` |
| `GET /accounting/document-mappings`; `GET /financial-years/{financialYear}/period-locks` | Company | `accounting.view` |
| `GET /accounting/trial-balance`; `GET /dashboard/summary` | Company | `accounting.report.view` |
| `POST /financial-years/{financialYear}/period-locks` | Company | `accounting.period.manage` |
| `GET /approvals` | Company | `approval.view` |
| `POST /approvals/{approval}/approve`; `POST /approvals/{approval}/reject` | Company | `approval.review` or `payment.release` |
| `GET /payments`; `GET /payments/{payment}`; `GET /payments/outstanding-aging` | Company | `payment.view` |
| `POST /payments/receipts`; `POST /payments/payments` | Company | `payment.manage` |
| `POST /payments/reminders` | Company | `payment.reminder.manage` |
| `GET /invoices`; `GET /sales/documents`; `GET /sales/documents/{document}` | Company | `sales.view` |
| `POST /sales/documents`; `PUT/PATCH /sales/documents/{document}`; `DELETE /sales/documents/{document}`; `POST /sales/documents/{document}/issue|convert|cancel` | Company | `sales.manage` |
| `DELETE /documents/{document}` | Company | `sales.manage` |
| `GET /purchases/documents`; `GET /purchases/documents/{document}` | Company | `purchase.view` |
| `POST /purchases/documents`; `PUT/PATCH /purchases/documents/{document}`; `DELETE /purchases/documents/{document}`; `POST /purchases/documents/{document}/issue|convert|cancel` | Company | `purchase.manage` |
| `GET` sales/purchase document `/pdf` and `/shares`; `GET /sales/documents/{document}/whatsapp-share` | Company | `output.view` |
| `POST` sales/purchase document `/email`; `POST /sales/documents/{document}/resend-email` | Company | `output.manage` |
| `GET /compliance/reports/{gstr-1,gstr-3b-summary,hsn-summary,purchase-register}`; `GET /compliance/submissions`; `GET /compliance/submissions/{submission}` | Company | `compliance.view` |
| `POST /compliance/e-invoices/{document}/prepare`; `POST /compliance/e-way-bills/{document}/prepare` | Company | `compliance.manage` |
| `GET /data-exchange/export/{parties.csv,products.csv,parties.xlsx,products.xlsx,tally.xml}` | Company | `data_exchange.view` |
| `POST /data-exchange/import/{parties,products}` | Company | `data_exchange.manage` |

Use the role matrix in section 14 to decide which controls to show. The backend remains authoritative: a hidden button is not a substitute for handling a `403`.

The route list does **not** register `/products/{product}/variants` routes. Product creation returns an automatically generated default item relation, but clients cannot create or manage separate variants through these API routes.

### Additional registered endpoint contracts

- **Invitations:** `POST /members/invitations` requires `name`, `email`, and `role` (`super_admin`, `admin`, or `accountant`). Only a super admin can grant the `super_admin` role, and that action requires `current_password` in the JSON body. It sends an email and returns `202 Accepted` with the invitation ID, email, role, and 72-hour expiry. The invitee accepts through public, six-per-minute `POST /auth/invitations/accept` with `{ "token": "<64-character-token>", "password": "...", "password_confirmation": "..." }`. Success returns `201`, creates the user and membership, and sets `must_change_password: true`.
- **Super-admin access changes:** `POST /members` requires JSON `current_password` when adding an existing user as a super admin. `PUT /members/{userId}` requires it when changing a role to or from `super_admin`; `DELETE /members/{userId}` requires it when removing a super admin. Send the field in the JSON body, including for `DELETE`; query strings and headers are not accepted. Missing, incorrect, throttled, or locked confirmations return `422` with `errors.current_password` and the generic message `Password incorrect or try again later.` Five confirmation attempts within ten minutes are rate-limited per user; account lockout occurs after five combined login/confirmation failures and lasts 15 minutes. Successful confirmation clears the user's shared login-failure counter.
- **Role hierarchy:** Admins cannot grant the `super_admin` role, update/remove super admins, or reset a super admin's password. These denials return `403` with `{ "message": "This action is not permitted.", "code": "authorization.denied" }`. Super admins cannot change their own role or reset another super admin's password through the member-reset endpoint. Self role changes/removals are denied with `403`; a change that would leave the company without any super admin returns `409`. A super admin may manage another super admin after step-up confirmation. Use `POST /auth/password/change` for a user's own password change.
- **Session revocation:** `DELETE /auth/sessions/{tokenId}` revokes a token belonging to the signed-in user and returns `{ "message": "Session revoked." }`. `DELETE /auth/sessions` revokes the user's other sessions and returns `revoked_count`.
- **Legal entities:** `GET/POST /legal-entities` and `GET/PUT/PATCH/DELETE /legal-entities/{legal_entity}` are company-scoped. Creation requires `legal_name`; optional fields include `trade_name`, GSTIN, contact/address fields, state, postal code, and three-letter currency. A GSTIN may be repeated across companies, but not within the selected company; create/update duplicates within that company return `422`. Create returns `201` with a `data` object; updates return the refreshed object; deletion returns `204`. The primary entity cannot be deleted or deactivated.
- **Master details:** `/masters/units/{id}`, `/masters/hsn-sac-codes/{id}`, and `/masters/tax-rates/{id}` each support `GET`, `PUT/PATCH`, and `DELETE`, using `master.view` for reads and `master.manage` for writes.
- **Dashboard:** `GET /dashboard/summary` requires `accounting.report.view`. Optional filters are `as_of_date`, `from_date` (`YYYY-MM-DD`), and a company-owned `legal_entity_id`; `from_date` cannot follow `as_of_date`. Recent activity is loaded separately from `GET /dashboard/recent-activity`, not from the summary response. `GET /dashboard/top-customers` requires `accounting.report.view` and additionally `party.view`, `sales.view`, and `payment.view`. It accepts `from_date`, `to_date`, `as_of_date`, `limit` (1-25, default 5), and `sort_by` (default `revenue`; also `invoice_total`, `payment_total`, `outstanding_amount`, or `invoice_count`). The response includes `period`, `as_of_date`, `sort_by`, `currency`, and customer rows in `data`; each row includes `revenue` (net billed sales: invoice subtotals less sales returns and credit notes for the period), invoice count/total/paid/outstanding/overdue amounts, and payment count/total. Invoice and sales-document lists are returned newest-first by document date, then ID. Sales-document rows include nullable `payment_mode` and `payment_mode_name`, plus `payment_status`, `due_status`, `paid_amount`, and `paid_on`. The dashboard does not expose a reconciliation-exception report.
- **Approvals:** `GET /approvals?status=pending|approved|rejected` requires `approval.view` and returns a paginator (default status is pending). `POST /approvals/{approval}/approve` requires `approval.review` or `payment.release`; `POST /approvals/{approval}/reject` uses the same permission and requires a `reason` string up to 2,000 characters. Successful actions return `{ "data": ... }`. By default, the requester cannot approve their own request. The `allow_self_approval` setting is retained for existing requests; new approval requests are generated for accountants, and they cannot self-approve. Rejection creates no payment or journal.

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
- Individual create and update responses wrap the returned record as `{ "data": { ... } }`, including companies, branches, financial years, parties, products, price lists, legal entities, masters, accounts, journals, payments, and trading documents.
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
| `409`  | Conflict, such as duplicate member, protected owner, or a business-state conflict | Show the returned message |
| `422`  | Invalid fields or business rule                                       | Show field errors and keep the form values                                                                                                                        |
| `429`  | Rate limit reached                                                    | Show a retry message; wait for `Retry-After` seconds before retrying; avoid automatic rapid retries |

The API rate limits are configurable through server environment values. Shared API ceilings are 120 requests/minute per company and user plus 600 total per authenticated user when `X-Company-ID` is supplied; authenticated requests without company context are limited to 120/minute per user, and unauthenticated requests to 120/minute per IP. Separate groups prevent exhausting one action group (such as exports) from consuming another group's bucket: login/registration/invitation acceptance 6/minute; GST lookups 60/minute per IP; finance writes 60/minute per user and company; member administration and account security 10/minute; imports 10/minute; exports, PDFs, and share reads 60/minute; outbound email/reminders 10/minute. A `429` keeps the standard JSON error format and includes `Retry-After` in seconds; it does not expose internal limiter keys or configured ceilings. Wait for that header before retrying and do not automatically replay mutations. Debounce GST lookups and dashboard/report polling. This request throttle is not an account lockout or progressive-delay policy.

API responses include `Cache-Control: private, no-store, max-age=0` by default to prevent sensitive company data from being stored by intermediaries or browsers. `GET /masters/units`, `/masters/hsn-sac-codes`, and `/masters/tax-rates` instead return a company-scoped `ETag` with `Cache-Control: private, max-age=0, must-revalidate`; send the saved value in `If-None-Match` to receive `304 Not Modified` when unchanged. Re-fetch after a master mutation, and never share ETags or responses between companies. API responses also include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and a generated `X-Request-ID` header. The current API does not guarantee a `code` or `request_id` field in every error body; some errors contain only `message`, validation errors commonly contain `message` and `errors`, and `X-Request-ID` is the supported request-ID location. Read the header for support reports. Do not log bearer tokens or sensitive request bodies.

## 4. Foundation screens

| Screen/use                  | Endpoints                                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| State selector              | `GET /gst/states`                                                                                                                                               |
| Optional GSTIN format check | `POST /gst/validate-gstin` with `{ "gstin": "27AAPFU0939F1ZV" }`                                                                                                |
| Company profile             | `GET /company`; `PATCH /company`                                                                                                                                |
| Branches                    | `GET/POST /branches`; `GET/PUT/PATCH/DELETE /branches/{branch}`                                                                                                 |
| Financial years             | `GET/POST /financial-years`; `GET/PUT/PATCH/DELETE /financial-years/{financial_year}`                                                                           |
| Units, HSN/SAC, tax rates   | `GET/POST /masters/units`, `/masters/hsn-sac-codes`, `/masters/tax-rates`; each resource also supports item `GET`, `PUT/PATCH`, and `DELETE`                    |
| Legal entities              | `GET/POST /legal-entities`; `GET/PUT/PATCH/DELETE /legal-entities/{legal_entity}`                                                                               |
| Team and access             | `GET /members`, `GET /roles`, `GET /permissions`; add/manage members with `POST /members`, `POST /members/invitations`, `PUT /members/{userId}`, and `DELETE /members/{userId}` |
| Audit history               | `GET /audit-logs`                                                                                                                                               |

Member creation requires that the member has already registered. Send their email and one of `super_admin`, `admin`, or `accountant`.
`GET /members` returns a Laravel paginator; a member row's `role` may be `null`, which the UI displays as “No role assigned”.

### Foundation request fields

These are the supported fields for frontend forms. For update calls, send only changed fields unless otherwise noted.

| Resource / action                          | Required fields                                                            | Optional fields / notes                                                                                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Register `POST /auth/register`             | `name`, `email`, `password`, `password_confirmation`, `company.legal_name` | Optional `company.trade_name`, `gstin`, `email`, `phone`, `address`, `state_code`, `postal_code`, `currency`, logo/signatory paths, bank details, IFSC, branch, UPI ID and QR path; password must meet the stated complexity rule |
| Create another company `POST /companies`   | `legal_name`                                                               | Optional `trade_name`, `company_code`, `pan`, `gstin`, `email`, `phone`, `address`, `city`, `website`, `state_code`, `postal_code`, `currency`, logo/signatory paths, bank details, IFSC, branch, UPI ID and QR path |
| Update company `PUT/PATCH /company`        | No fields are individually required                                        | Partial update; accepts the same company profile fields as company creation, plus `company_code` and `pan`; preserve existing values for omitted keys |
| Branch                                     | On create: `name`, `code`                                                  | `address`, `state_code`, `postal_code`, `gstin`, `is_active`                                                                                                |
| Financial year                             | `name`, `start_date`, `end_date`                                           | `is_current`, `status` (`open` or `closed`); dates cannot overlap another company financial year                                                            |
| Unit                                       | On create: `code`, `name`                                                  | `symbol`, `is_active`                                                                                                                                       |
| HSN/SAC code                               | `code`, `type`, `description`                                              | `type` is `hsn` or `sac`; HSN length is 2, 4, 6, or 8 digits; SAC length is 6 digits                                                                        |
| Tax rate                                   | `name`, `type`, `rate`                                                     | `type` is `gst`, `cess`, `tds`, or `tcs`; `rate` is 0–100; optional `effective_from`, `effective_to`, `is_active`                                           |
| Legal entity                              | On create: `legal_name`                                                    | `trade_name`, `gstin`, `email`, `phone`, `address`, `state_code`, `postal_code`, `currency`; `gstin` must pass GSTIN format validation                    |
| Invite member `POST /members/invitations` | `name`, `email`, `role`                                                    | Role is `super_admin`, `admin`, or `accountant`; only a super admin can grant `super_admin`, with JSON `current_password`; invite expires after 72 hours and is sent by email |
| Add member `POST /members`                 | `email`, `role`                                                            | Email must belong to a user who has already registered; role is `super_admin`, `admin`, or `accountant`; super-admin grant requires JSON `current_password` |
| Change member role `PUT /members/{userId}` | `role`                                                                     | Same assignable roles; super-admin changes require JSON `current_password`; admins cannot modify super admins; the last super admin cannot be demoted |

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
| Duplicate GSTIN for a legal entity within the selected company | `422` | `errors.gstin: ["The gstin has already been taken."]` |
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
defines a unique rule: company GSTINs are unique globally, party GSTINs and legal-entity GSTINs are unique within a company.
Branch GSTINs do not have a duplicate uniqueness rule.

### Foundation response mapping

- `GET /gst/states` returns `{ "data": [{ "code": "27", "name": "Maharashtra" }] }`; use `code` for `state_code`.
- `GET /companies` returns `{ "data": <paginator> }`; each company record includes the database record's company fields. Registration returns a single `company` object, while login and `/auth/me` return a `companies` array.
- `GET /roles` returns `{ "data": [{ "id", "name", "guard_name", "permissions": [{ "id", "name" }] }] }`.
- `GET /permissions` returns `{ "data": ["permission.name", ...] }`.
- Company, branch, financial-year, legal-entity, party, product, price-list, master, account,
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
- `sort` or `sort_by`: `latest`, `oldest`, `ascending`, `descending`, `asc`, or `desc`.
- `per_page`: 1–100.

Routes: `GET/POST /parties`; `GET/PUT/PATCH/DELETE /parties/{party}`; `DELETE /customers/{customer}`; `DELETE /vendors/{vendor}`.

Use `GET /parties?type=customer&sort=latest` for customers newest first or `GET /parties?type=vendor&sort=oldest` for vendors oldest first. `ascending` and `asc` are oldest first; `descending` and `desc` are newest first. List responses provide `customer_number` and `vendor_number` for display in the corresponding role tables. The role-specific delete routes archive a standalone customer/vendor or remove that role from a `both` party. `DELETE /parties/{party}` continues to archive the whole party.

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

Supported party fields are `type`, `display_name`, `legal_name`, `gstin`, `tax_id`, `tax_id_type`, `email`, `phone`, `state_code`, `is_active`, `billing_address`, and `shipping_address`. `tax_id` and `tax_id_type` must be supplied together. Allowed tax-ID types are `GSTIN`, `VAT`, `EIN`, `TRN`, `ABN`, and `other`; non-GST IDs are opaque and receive only length/allowed-character checks. GSTIN is accepted only for an Indian party and must agree with the Indian state code. A foreign party may omit GSTIN and Indian state code.

Each address supports `name`, `address_line1` (required when the address is provided), `address_line2`, `city` (required), `state_code`, `postal_code`, `country`, and `region`. `country` is an ISO 3166-1 alpha-2 code; if it is omitted or blank, the address is stored as `IN` for compatibility. `state_code` is an Indian GST state code and must be omitted for other countries; use `region` for their state/province. Postal codes are strict for IN, US, GB, CA, and AU; other countries accept up to 20 ASCII letters, digits, spaces, and hyphens. Phone input must be a valid number for the billing address country (or shipping country when billing is absent); an explicit `+` number is parsed internationally. When `phone` is created or changed, invalid values return `422`. An unrelated partial update does not revalidate an unchanged legacy phone. Responses include server-generated `phone_e164`; do not send or calculate it yourself. Existing phone numbers are not backfilled, so `phone_e164` remains `null` for them until the phone is changed. A country change alone does not revalidate or rewrite an unchanged phone number.

Create, detail, and update responses now include `tax_id`, `tax_id_type`, and `phone_e164`; address records include the existing `country` plus the new `region`. The party list remains a restricted summary and does not include these additional fields. The response's address array contains address records with `type` set to `billing` or `shipping`.

Party CSV/XLSX import remains compatible with the original required header:

```text
type,display_name,legal_name,gstin,email,phone,state_code
```

The following optional columns may be appended: `tax_id`, `tax_id_type`, `billing_address`, and `shipping_address`. Address cells must be JSON objects using the address fields above; rows with malformed JSON fail with `errors.rows.<row>` and a message naming the row and column. The import is atomic: validation failure means no rows are created. The same party validation is used for API, CSV, and XLSX, including country-aware phone/postal checks and GSTIN/tax-ID rules. For example, append these columns and use JSON address cells:

```csv
type,display_name,legal_name,gstin,email,phone,state_code,tax_id,tax_id_type,billing_address,shipping_address
customer,Example US buyer,,,,2025550123,,12-3456789,EIN,"{""address_line1"":""10 Main Street"",""city"":""New York"",""country"":""US"",""postal_code"":""10001"",""region"":""New York""}",
```

CSV/XLSX exports include all four optional columns; `phone_e164` is recomputed from `phone` during import and is not an import field. Export formulas are neutralized for ordinary text and values nested in the JSON address columns. `tax_id` is present in the export because the existing party-export permission is `data_exchange.view`; audit logs mask tax identifiers and do not record full values.

### Party documents and pending payments

Use company-scoped `GET /api/v1/parties/{party}/pending-summary` for the party financial overview and awaiting-entry figures. Read financial totals from `data.financial_overview` and awaiting-entry totals from `data.awaiting_entry`. Do not add `estimated_total_pending` to Financial Overview totals; linked invoices and bills are already represented in official outstanding balances.

Upload documents with multipart `POST /api/v1/parties/{party}/documents`. Uploads begin as `not_entered`; they do not change Financial Overview and appear only in the Awaiting entry figures until entered. Agreements and KYC documents are non-accounting records and must not be entered as invoices or bills. KYC uploads use `category: "kyc"` with the chosen KYC type in `kyc_type`.

Only bill documents can be entered. Use `POST /api/v1/parties/{party}/documents/{document}/enter` with required `invoice_no`, `invoice_date`, and `amount`. GST details are optional; when `gst_rate` is supplied, `taxable_amount` is required. GST component amounts may be supplied instead of a rate, and `place_of_supply` accompanies tax details. For a party with both customer and vendor roles, require `accounting_direction` with `sales` or `purchase`.

A `200` response means the bill was entered and now contributes to official figures. A `202` response means a vendor bill is pending approval and must not be counted in totals until approved. When `needs_tax_review` is true, show an Add tax details warning. Refresh the document list and pending summary after entry or payment. Record payments with `POST /api/v1/parties/{party}/documents/{document}/payments`.

Dashboard attention items come from `GET /api/v1/dashboard/summary`; render items with `type: "needs_tax_review"` as tax-review attention. Do not offer cancel for linked vendor bills. Linked customer invoices use the normal invoice cancellation flow.

### Products and services

Routes: `GET/POST /products`; `GET/PUT/PATCH/DELETE /products/{product}`. The product API accepts no separate item-management routes.

`GET /products` accepts `q` (name prefix, 2–100 characters), `type` (`product` or `service`), `is_active`, and `per_page`. Search checks the name only, not SKU. List rows contain `id`, `type`, `name`, `unit_id`, `hsn_sac_code_id`, `tax_rate_id`, and `is_active`; SKU and item relations are not selected in the list response.

`POST /products` validates these fields:

| Field | Validation / behavior |
| --- | --- |
| `item_name` or `name` | On create, provide at least one; each is a string with maximum 255 characters. On update, both may be omitted for a partial update. |
| `description` | Optional, nullable string, maximum 5,000 characters |
| `unit_id` | Optional integer referencing an active unit in the selected company; the first active company unit is used when omitted |
| `hsn_sac_code_id` | Optional nullable integer referencing a code in the selected company |
| `hsn_sac_code` | Optional nullable string, maximum 8 characters; when supplied it must match a company SAC code |
| `tax_rate_id` | Optional nullable integer referencing a tax rate in the selected company |
| `is_active` | Optional boolean |

The endpoint creates a service item (`type: "service"`), assigns its SKU on the server, and creates its default item relation. It does not use caller-supplied `type`, `sku`, or `variants` request fields. Omitting both name fields on create returns `422 Unprocessable Entity`. If the company has no active unit and none is provided, creation returns a validation error. Example:

```json
{
  "item_name": "Monthly Retainer",
  "unit_id": 1,
  "hsn_sac_code": "998313",
  "tax_rate_id": 2,
  "description": "Monthly service",
  "is_active": true
}
```

Create returns `201` with `{ "data": { ... } }`; detail returns the same envelope and includes linked `unit`, `hsnSacCode`, `taxRate`, and the generated default item relation. `DELETE /products/{product}` archives the item and returns `204`.

Updates accept the same validated field set. `unit_id` and `hsn_sac_code_id` are persisted when supplied; both must belong to the selected company, and the unit must be active. `hsn_sac_code_id` may be `null`. `item_name`/`name`, `description`, `tax_rate_id`, `is_active`, and `hsn_sac_code` are also applied by the handler. Product/service type and SKU are not editable through this endpoint.

CSV/XLSX product import is a separate contract and supports `type`, `name`, `sku`, `description`, `unit_id`, `hsn_sac_code_id`, and `tax_rate_id`. See Section 10 for its exact header.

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

## 6. Phase 3 accounting screens and endpoints

All routes in this section require authentication and `X-Company-ID`. Monetary values should be submitted as decimal strings with at most two fractional digits.

### Chart of accounts and account ledger

Routes: `GET/POST /accounts`; `GET/PUT/PATCH/DELETE /accounts/{account}`. Lists support `q` (two or more characters, code/name prefix), `type`, `parent_id`, `is_active` (`true` or `false`), `is_payment_account` (`true` or `false`), and `per_page` (1–100). Use `GET /accounts?type=asset&is_active=true&is_payment_account=true&per_page=100` for payment/deposit eligible accounts.

Create an account with:

```json
{
  "code": "1000",
  "name": "Cash",
  "type": "asset",
  "parent_id": null,
  "is_group": false,
  "is_payment_account": true
}
```

`is_payment_account` explicitly marks an active, non-group asset account as eligible for receipts, supplier payments, and gateway settlement. Existing accounts default to `false`; no accounts are automatically classified. Set it when creating an account or update an eligible existing account with `PATCH /accounts/{account}` and `{"is_payment_account": true}`. Accounts referenced as payment-method defaults cannot be made ineligible or archived until those mappings are cleared or changed. Account types are `asset`, `liability`, `equity`, `income`, and `expense`. A parent must be an active group of the same type; group accounts cannot receive journal lines. Accounts with children cannot be archived, and an account with posted journal history cannot change its type or parent.

Use `GET /accounts/{account}/ledger?financial_year_id={id}&from_date=2026-04-01&to_date=2026-04-30&per_page=50`. Dates are optional and default to the selected financial year's range. The ledger contains posted entries only and uses cursor pagination. Each row includes debit, credit, document details, `running_balance`, and `balance_side`; send the returned `next_cursor` as `cursor` to load more rows.

### Draft and posted journals

Routes: `GET/POST /journals`; `GET/PUT/PATCH/DELETE /journals/{journal}`; `POST /journals/{journal}/post`; `GET/POST /journals/{journal}/documents`. List filters include `name` (voucher-name search), `financial_year_id`, `status` (`draft` or `posted`), `from_date`, `to_date`, and `per_page`.

Journal list and detail responses may include `documents`. List attachments with `GET /journals/{journal}/documents`. Upload a supporting file with company-scoped multipart form data to `POST /journals/{journal}/documents`, using `file`, `type=journal_voucher`, and optional `title`. PDF, JPEG, and PNG files up to 10 MB are accepted; do not set `Content-Type` manually. Multiple attachments are uploaded as separate requests to this route. Replace an attachment by uploading its replacement and then deleting the old record with `DELETE /documents/{document}`; this is not an in-place document update. The delete route currently requires `sales.manage`, so an accounting user without that permission cannot complete replacement or deletion. If replacement upload succeeds but deletion fails, both attachments remain. Journal create/update also accepts optional `file`, `document`, or `document_title` fields.

Journal list and detail responses include `financial_year_id` as the record ID and a `financial_year` object with `name`, `start_date`, `end_date`, and additive `legal_entity_id`/`legal_entity` identity fields. The nested entity includes `id`, `legal_name`, `trade_name`, and `gstin`. Display the financial-year name or date range from that object, not `financial_year_id`.

Create a draft:

```json
{
  "financial_year_id": 1,
  "entry_date": "2026-04-02",
  "payment_method": "bank_transfer",
  "reference": "Opening-1",
  "narration": "Initial funds",
  "lines": [
    { "account_id": 1, "debit": "100.00", "credit": "0.00" },
    { "account_id": 2, "debit": "0.00", "credit": "100.00" }
  ]
}
```

A journal requires 2–100 lines. Each line must have exactly one positive debit or credit, and all accounts must be active leaf accounts in the selected company. Drafts may be saved before balancing; posting requires exact debit/credit equality. The server assigns a number only when posting succeeds, so drafts and failed posts do not consume numbers. Posted journal numbers use `JV/26-27/0001` format, with a separate sequence per legal entity, document type, and financial year. Posted journals are immutable; create a correcting journal instead. Drafts can be updated or deleted unless a `journal.post` approval is pending.

The journal API still requires `account_id` on every line; the frontend keeps this mapping internal and does not expose ledger-account choices. The company line is fixed to the selected company's configured account. Every other line, including lines in existing drafts, requires an active customer or vendor party. Selecting a customer maps to `SYS-AR`, and selecting a vendor maps to `SYS-AP`; these control-account IDs remain in the unchanged API request. Journal detail responses include the linked `party` and `display_account_name` when available. Voucher detail and PDF tables show party names and the company name rather than ledger labels; legacy non-company lines without a party are shown as unlinked.

The journal may include an optional voucher-level `payment_method`. Use an active method's `value` from `GET /payment-methods?is_active=true` (for example, `cash` or `bank_transfer`). The API validates the method against the selected company and includes it in journal list/detail responses. Send `null` on draft updates to clear a previously selected method.

When `auth.approval_required=true`, accountants use a two-step workflow. `POST /journals/{id}/post` takes no request body and returns HTTP `202` for an accountant:

```json
{
  "data": {
    "id": 123,
    "status": "draft",
    "document_number": null,
    "posted_by": null,
    "posted_at": null,
    "total_debit": "100.00",
    "total_credit": "100.00"
  },
  "approval": {
    "action": "journal.post",
    "subject_type": "journal_entry",
    "subject_id": 123,
    "status": "pending"
  }
}
```

The `data` value is the full existing journal-detail resource; the example shows its key pending fields. The `approval` value is the full `ApprovalRequest`. Repeating the post request while pending returns the same approval. A pending journal cannot be edited or deleted; those routes return HTTP `409` with `{ "message": "This journal is awaiting posting approval and cannot be changed." }`.

An authorized approver calls the existing `POST /approvals/{approval}/approve` route. It returns HTTP `200` with `{ "data": { "approval": <approved ApprovalRequest>, "result": <posted journal> } }`; `result.status` is `posted`. A second approval attempt returns HTTP `409` with `{ "message": "This approval request has already been decided." }`. Rejection returns HTTP `200` with `{ "data": <rejected ApprovalRequest> }` and leaves the journal draft and ledger unchanged. With `auth.approval_required=false`, the original journal-post behavior remains HTTP `200` with `{ "data": <posted journal> }`.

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

Sales and purchase document list and detail responses include `financial_year_id` as the record ID and a `financial_year` object with `name`, `start_date`, `end_date`, and additive `legal_entity_id`/`legal_entity` identity fields. The nested entity includes `id`, `legal_name`, `trade_name`, and `gstin`. Display the financial-year name or date range from that object, not `financial_year_id`.

For `sales_invoice`, `sales_quote`, and `sales_proforma` creation, use the company’s open `financial_year_id` and an active customer `party_id` (`both` parties are also valid). Each line supplies `item_name`, `quantity`, and `unit_price`; `hsn_sac_code`, `description`, `discount_percent`, `tax_rate_id`, `cess_rate_id`, and `tax_inclusive` are optional in the API. `due_date` is optional, and the PDF omits the due-date row when no date is supplied. `copy_label` is the printed copy label (for example, `ORIGINAL FOR RECIPIENT`). Monetary calculations use minor currency units and round at line/tax calculation boundaries; display returned line and document totals as authoritative instead of recomputing them in the browser.

The proforma entry form should otherwise mirror the sales invoice form, but must not show product/catalog or variant selection. Enter proforma lines manually with an item name and HSN/SAC code, along with the same quantity, price, description, discount, and tax fields used by the invoice form. The API accepts `variant_id` for catalog-based lines, but the proforma frontend should omit it; without a variant, `item_name` is required. HSN/SAC is optional in the current API contract, even though the form should provide the field for manual entry.

When `variant_id` is supplied, `tax_rate_id` defaults to the product tax rate; without a variant, provide `tax_rate_id` when the manual line needs GST. Confirm tax rounding with your CA and compliance provider before go-live.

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

`tax_inclusive` is `true` when `unit_price` is the tax-inclusive amount; set it to `false` or omit it for tax-exclusive pricing. `due_date` may be omitted or set to `null`; document PDFs do not require it.

Send an `Idempotency-Key` header on document creation and conversion (8–100 characters using letters, numbers, `.`, `_`, `:`, or `-`). A retry with the same key and payload returns the original document; reusing the key with a different payload returns `409`. Keep the same key only when retrying the same user action; generate a new key for a new document.

New documents are drafts. `POST /sales/documents/{id}/issue` or the purchase equivalent validates the financial year and period lock, assigns a per-type sequence, and posts tax invoices/returns atomically. Quotes, proformas, orders, and challans do not create accounting entries. Drafts may be updated or deleted; issued tax invoices are immutable and support only cancellation/credit-note workflows. Journal posting follows the existing Phase 3 accounting rules.

When approval is required, an accountant's `POST /payments/payments` returns `202 Accepted` with `approval_required: true` and `data.status: "pending"`. Super admins and admins create payments directly with `201`; idempotent replays return `200`. Sales invoices and receipt vouchers issue/post immediately without approval. Other sales/purchase document issues return `202` only for accountants; super admins and admins issue directly. An admin or super admin can review an accountant's request.

Sales document and journal voucher numbers use separate sequences per legal entity, document type, and financial year. The year segment comes from the selected financial year's start/end dates, not today's date. Existing issued numbers are never rewritten; the existing counter continues for the same entity, year, and document type. Examples:

```text
Domestic sales tax invoice: INV/26-27/0001
Export series (reserved; not issued until Phase 3B): EXP/26-27/0001
Sales credit note: CN/26-27/0001
Purchase debit note: DN/26-27/0001
Quotation: QT/26-27/0001
Proforma: PF/26-27/0001
Journal voucher: JV/26-27/0001
Receipt: RC/26-27/000001
Payment: PY/26-27/000001
```

GST tax invoice/credit/debit-note series are limited to 16 characters and the approved `INV`, `CN`, and `DN` examples use only letters, digits, `/`, and `-`. `EXP` is reserved for a later phase and is not selected automatically from the current supply category. Other document series are not GST tax invoice serials. The backend allocates numbers within the financial-year transaction/lock. The financial year runs April to March; e.g., a document dated 2026-03-31 uses `25-26`, and one dated 2026-04-01 uses `26-27`.

| Document type | Series | Example | Characters |
|---|---|---|---:|
| Sales tax invoice | `INV` | `INV/26-27/0001` | 14 |
| Reserved export invoice | `EXP` | `EXP/26-27/0001` | 14 |
| Sales credit note | `CN` | `CN/26-27/0001` | 13 |
| Purchase debit note | `DN` | `DN/26-27/0001` | 13 |
| Quotation | `QT` | `QT/26-27/0001` | 13 |
| Proforma | `PF` | `PF/26-27/0001` | 13 |
| Sales order | `SO` | `SO/26-27/0001` | 13 |
| Sales return | `SR` | `SR/26-27/0001` | 13 |
| Receipt | `RC` | `RC/26-27/000001` | 15 |
| Payment | `PY` | `PY/26-27/000001` | 15 |
| Journal voucher | `JV` | `JV/26-27/0001` | 13 |

Series are keyed by the backend document type and the selected financial year, whose `legal_entity_id` scopes the sequence. `company_code` is not embedded in generated numbers. Existing issued numbers, including longer historic values, remain unchanged.

### Conversion and return behavior

#### Quotation workflow for the frontend

A quotation is a `sales_quote` document. Create it as a draft with `POST /api/v1/sales/documents`, then issue it with `POST /api/v1/sales/documents/{quoteId}/issue`. Include an `Idempotency-Key` header when creating it. A draft has no document number; issuing it assigns the quotation sequence, such as `QT/26-27/0001`. The quotation is a non-accounting document: issuing it does not create an accounting journal.

The create form requires `financial_year_id`, `document_type: "sales_quote"`, `document_date`, `party_id`, and at least one line. The financial year must be open and the date must fall within it; the party must be an active customer or `both`. Each line requires `quantity` (greater than zero, up to 3 decimal places) and `unit_price` (zero or greater, up to 2 decimal places); provide `item_name` when not selecting an optional catalog `variant_id`. `hsn_sac_code`, description, discount, tax and tax-inclusive pricing are optional according to the API validation. Place of supply may be inferred from the party/company, but the API requires it if it cannot infer a state. Other optional document fields include `due_date`, `copy_label`, `branch_id`, `supply_category`, `reference`, and `notes`. `terms` is not accepted by the current create/update validator. Use returned totals as authoritative.

Example manual-line request:

```http
POST /api/v1/sales/documents
Idempotency-Key: quote-create-0001
Content-Type: application/json
```

```json
{
  "financial_year_id": 1,
  "document_type": "sales_quote",
  "document_date": "2026-04-04",
  "party_id": 10,
  "place_of_supply": "27",
  "lines": [
    {
      "item_name": "Consulting service",
      "hsn_sac_code": "998313",
      "quantity": "1.000",
      "unit_price": "1000.00"
    }
  ]
}
```

Only offer conversion actions for an **issued** quotation. Conversion creates a separate draft and leaves the issued quote unchanged. The supported targets and numbering are:

| Convert issued quote to | New draft type | Number assigned when new draft is issued | Accounting journal? |
| --- | --- | --- | --- |
| Sales order | `sales_order` | `SO/26-27/0001` | No |
| Proforma invoice | `sales_proforma` | `PF/26-27/0001` | No |
| Tax invoice | `sales_invoice` | `INV/26-27/0001` | For a nonzero total |

**Important:** converting a quotation to a sales order does **not** make a tax invoice and does **not** assign an `INV` number. It creates a sales-order draft; issuing that draft assigns an `SO` number. To invoice later, first issue the sales order, convert that issued order to a `sales_invoice` draft, then issue the invoice. Alternatively, convert the issued quotation directly to a `sales_invoice` draft. Only issuing the `sales_invoice` assigns an `INV` number; it creates an accounting journal when its total is nonzero.

Conversion request:

```http
POST /api/v1/sales/documents/{quoteId}/convert
Idempotency-Key: quote-to-order-0001
Content-Type: application/json
```

```json
{
  "document_type": "sales_order",
  "document_date": "2026-04-04"
}
```

`document_type` is required. `document_date`, `due_date`, `reference`, `notes`, and `lines` may be overridden; if `lines` is omitted, the source quotation's lines are copied. The API carries forward the source's financial year, party, branch, place of supply, supply category, notes/terms, and tax settings. The response is the newly created draft under `data`; it includes `source_document` so the frontend can show the origin quote. A successful first conversion returns `201`; an idempotent retry with the same key and payload returns the same document with `200`. Use a new key for a new conversion.

Issuing a quote or sales order may return `202 Accepted` for an accountant when approval is required; that means the document remains a draft pending approval. Handle that response as pending, not issued. Super admins/admins issue directly under the documented approval policy. On successful issue, refresh the document from the response and display its assigned type-specific number.

The current API does not expose quotation-specific `valid_until` or `quote_status` fields. Do not send or rely on those as server fields. If the frontend needs an expiry date, it requires a separately agreed frontend-only behavior or a future API change; do not treat `due_date` as `valid_until`.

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

**Planned frontend-only document UI restriction:** the frontend must not offer `delivery_challan`, `purchase_order`, `purchase_invoice`, or `purchase_return` as new document types or conversion targets. Remove only Sales Order → Delivery Challan; retain Sales Order → Sales Invoice. The sales history filter is for existing records, not creation; it includes the active sales types, while existing delivery challans remain visible under All types without a dedicated filter. The API types, routes, and permissions above remain supported by the backend and must not be removed from the shared integration. Keep existing records available as read-only history, including purchase-invoice references in payment/allocation details and reports. Keep purchase-debit-note history and do not change its creation flow until the backend team confirms the supported workflow. Do not generate or rewrite document numbers in the frontend; use API-returned values. These UI restrictions are not security or data-integrity controls: the backend remains authoritative, and frontend validation errors must be shown explicitly.

### GST, totals, and accounting mappings

- For domestic supplies, intra-state GST is split into CGST/SGST; inter-state GST is calculated as IGST using the company/branch state versus place of supply.
- When seller state code and place-of-supply state code match, split GST equally between CGST and SGST. When they differ, use IGST.
- Tax-inclusive line prices return a rounded taxable amount and tax amount. Taxable value plus tax must equal the line/document total.
- Export and SEZ categories are zero-rated by this calculation. Cess is calculated separately.
- Optional TDS/TCS rates contribute to the document totals; purchase documents can use reverse charge. The exact calculation and totals are returned by the API—use them rather than recalculating in the browser.
- Default ledger mappings are provisioned for each company. Use `GET /accounting/document-mappings` to read them and `PATCH /accounting/document-mappings` to update any subset of the account IDs. Each mapped account must be an active, non-group account in the company with the required type.
- Invoice and return journals are balanced and link the receivable/payable party to the control-account line. These documents obey the selected financial year's status and period locks.

Phase 4 itself does not include payment processing; see Phase 5 below.

## 8. Phase 5 receipts, payments, and outstanding balances

All payment management routes require authentication and `X-Company-ID`. Monetary values are decimal strings with at most two fractional digits. Receipts are posted immediately to the double-entry ledger. Vendor payments are posted immediately only when approval is disabled; when approval is enabled, they remain pending and are posted only after an authorized approval.

### Receipts and supplier payments

- `GET /payments` — cursor-paginated payments; optional `direction` (`receipt` or `payment`), `party_id`, `status=posted`, `from_date`, `to_date`, and `per_page` (1–100).
- `GET /payments/{id}` — payment, journal, and invoice allocation details.
- `POST /payments/receipts` — record money received from a customer.
- `POST /payments/payments` — request/record money paid to a vendor. With approvals enabled, accountants receive HTTP `202` and a pending `payment.release` approval request; super admins and admins create the payment directly.
- `GET /payment-methods?is_active=true` — active company payment methods for receipt/payment forms, including `deposit_account_id` and a `deposit_account` summary (`id`, `code`, `name`) or `null`.
- `POST /payment-methods`, `GET /payment-methods/{id}`, `PUT/PATCH /payment-methods/{id}`, and `DELETE /payment-methods/{id}` — manage a company's payment-method options. Create/update may set `deposit_account_id` to an eligible account ID or `null` to clear the default. Delete deactivates the method; it does not remove historical payment values.

Payment list and detail responses include `financial_year_id` as the record ID and a `financial_year` object with `name`, `start_date`, `end_date`, and additive `legal_entity_id`/`legal_entity` identity fields. The nested entity includes `id`, `legal_name`, `trade_name`, and `gstin`. Display the financial-year name or date range from that object, not `financial_year_id`.

Each company starts with UPI, Bank Transfer, Credit Card, Cheque, Cash, and Other. Use each method's returned `value` in payment requests; custom methods get a stable generated value. Only active methods belonging to the selected company can be used. `company.view` can list/read methods; `company.manage` can create, update, and deactivate them.

`payment_method` must be the active method `value` returned by `GET /payment-methods` and is stored in the payment record. The default values are `upi`, `bank_transfer`, `credit_card`, `cheque`, `cash`, and `other`; custom methods use the generated value returned when created.
Existing and newly provisioned payment methods have no deposit default until an administrator configures `deposit_account_id`; accounts are not automatically classified.

Payment-method response example:

```json
{
  "data": [
    {
      "id": 12,
      "company_id": 5,
      "name": "Bank Transfer",
      "value": "bank_transfer",
      "is_active": true,
      "deposit_account_id": 51,
      "deposit_account": {
        "id": 51,
        "code": "BANK-01",
        "name": "Operating Bank"
      }
    }
  ]
}
```

`deposit_account` is a suggested default only. Receipt and payment requests still require `account_id`; the user may choose another eligible account manually. The API validates the selected account as active, non-group, asset, and marked `is_payment_account=true`.

Both write endpoints require an `Idempotency-Key` header (8–100 characters, letters/numbers/`.`/`_`/`:`/`-`). A retry with the same key and payload returns the original payment; reuse with a changed payload returns `409`.

For `POST /payments/payments` when approval is required, the exact response envelope is:

```json
{
  "data": {
    "action": "payment.release",
    "subject_type": "payment",
    "direction": "payment",
    "status": "pending",
    "payload": "<the validated payment request>",
    "requester_id": 12
  },
  "approval_required": true,
  "idempotent_replay": false
}
```

`data` is the full `ApprovalRequest` object (including its IDs, `idempotency_key`, `request_hash`, nullable decision/result fields, and timestamps); the abbreviated JSON above highlights the fields the UI needs. The initial request returns `202`; an identical idempotent retry returns `200` with the same approval and `idempotent_replay: true`.

Receipt and vendor-payment requests use the following shape. Include each selected invoice's payment amount in its allocation; do not send an `amount` field at the top level:

```json
{
  "financial_year_id": 1,
  "payment_date": "2026-04-03",
  "party_id": 1,
  "account_id": 2,
  "payment_method": "bank_transfer",
  "reference": "BANK-RECEIPT-1",
  "allocations": [{ "document_id": 10, "amount": "120.00" }]
}
```

Each request requires `financial_year_id`, `payment_date`, `party_id`, `account_id`, `payment_method`, `reference`, and at least one allocation. Every allocation contains `document_id` and a positive, two-decimal string `amount` no greater than that invoice's outstanding balance. Partial invoice payments are supported. Do not send `amount` at the top level. The server calculates the payment total from the allocations. `account_id` must be an active, non-group asset account marked `is_payment_account=true` in the selected company. Receipts require an active customer; payments require an active vendor; a `both` party is valid for either direction. The selected financial year must be open, the payment date must fall within it, and that date must not be period-locked.

Receipts select issued sales invoices for the customer; vendor payments select issued purchase invoices for the vendor. On success, the server returns the payment number, posted journal, invoice allocations, and payment status. After a partial payment, the invoice remains in the outstanding list with its reduced balance. `unallocated_amount` may still be included in responses and is `0` for new payments. Each save attempt requires an `Idempotency-Key`; reuse the same key only when retrying the identical request body. Generate a new key if the request changes. A different body with the same key returns `409`.

In the receipt form, manually entering a total distributes it across the displayed invoices in order: each invoice is filled to its balance before the remainder is applied to the next invoice. Totals above the combined outstanding balance are rejected.

Payment numbers are per direction and legal entity/financial year (`RC/26-27/000001` for receipts, `PY/26-27/000001` for vendor payments). Payment records cannot be edited or deleted after posting.

### Outstanding invoices for payment forms

For receipts, load the selected customer's sales invoices from `GET /invoices?party_id={customerId}&status=issued&outstanding=1`. For vendor payments, load purchase invoices from `GET /purchases/documents?party_id={vendorId}&document_type=purchase_invoice&status=issued&outstanding=1`. Both requests use company authentication and `X-Company-ID`. `outstanding=1` filters to positive balances. Rows include `id`, `document_number`, `document_date`, `due_date`, `grand_total`, and `balance`.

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

## 9. Phase 7 compliance preparation and reports

Compliance endpoints require authentication, `X-Company-ID`, and the `compliance.view` or `compliance.manage` permission. All report requests require `from_date` and `to_date` in `YYYY-MM-DD` format and are limited to 367 calendar days. Reports include issued invoices and returns only, are company-scoped, and use SQL aggregation plus cursor pagination for row-level results.

### GST reports

- `GET /compliance/reports/gstr-1?from_date=2026-04-01&to_date=2026-04-30&legal_entity_id={id}` — paginated outward invoices and credit/return documents with signed values, recipient GSTIN/category, seller legal-entity ID/name/GSTIN, and period totals. `legal_entity_id` is optional and must belong to the selected company.
- `GET /compliance/reports/gstr-3b-summary?from_date=2026-04-01&to_date=2026-04-30&legal_entity_id={id}` — outward and inward taxable/tax summaries for the optional selected legal entity. Input tax is a candidate summary only; eligibility, exemptions, reversals, and statutory set-off are not determined.
- `GET /compliance/reports/hsn-summary?from_date=2026-04-01&to_date=2026-04-30&legal_entity_id={id}` — outward quantity, taxable value, and tax grouped by HSN/SAC, unit, and legal entity.
- `GET /compliance/reports/purchase-register?from_date=2026-04-01&to_date=2026-04-30&legal_entity_id={id}` — supplier invoices, debit/return documents, GSTIN, seller legal-entity ID/name/GSTIN, and signed taxable/tax totals for manual GSTR-2B comparison.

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

## 10. Phase 8 output and data exchange

Output routes use the selected company, require authentication and company context, and only render or share issued documents. Permission requirements are listed above.

### PDF, email, and WhatsApp

- **Frontend PDF requirement:** generate Tax Invoice, Quote, Proforma, and Journal PDFs in the frontend application. Laravel must not be treated as the PDF layout source for the frontend redesign. Use the API response and seller settings for document data, totals, party details, HSN/SAC codes, billing/shipping addresses, payment status, and branding.
- Use one shared frontend document layout:
  - use API document types `tax_invoice`/`sales_invoice`, `quote`/`sales_quote`, and `proforma`/`sales_proforma`; title the documents `TAX INVOICE`, `QUOTATION`, and `PROFORMA INVOICE`;
  - default the copy label to `ORIGINAL FOR RECIPIENT`; support `DUPLICATE` and `TRIPLICATE`;
  - seller block, logo, document meta, party/billing/shipping columns, items table, totals, payment section, UPI QR, bank details, signature/stamp, notes, terms, page footer, and optional configurable watermark/powered-by logo;
  - show `This is not a tax invoice` below the Proforma title;
  - show `Terms & Conditions` from document-specific terms first, then fall back to `seller-settings.default_terms`; do not let an embedded seller snapshot mask configured seller terms;
  - quotation and proforma PDFs hide payment status and UPI QR; the API has no quotation-valid-until field, so do not label `document_date` as `Valid Until` unless the frontend has a separately defined validity date;
  - show the paid amount, balance, payment mode/date, and payment status only for tax invoices; unpaid invoices show `UNPAID` or `PARTIALLY PAID`;
  - generate the UPI QR locally from the UPI ID and invoice amount; do not send payment details to an external QR service;
  - display line/totals tax as `IGST 18.0%` for inter-state supply or separate `CGST 9.0%` and `SGST 9.0%` values for intra-state supply, using the API-calculated amounts;
  - render amount-in-words from the API when provided, otherwise use Indian amount words, for example `INR Sixteen Thousand, Five Hundred Rupees Only.`;
  - Journal Vouchers have only `Account`, `Debit`, and `Credit` columns, no narration column, and must have equal debit and credit totals before generating the PDF;
  - do not render ship-from, discount, SKU, transport, e-way bill, round-off, extra-charge, item-term, billing-period, or tax-inclusive-toggle data.
- `GET /sales/documents/{id}/pdf` and `GET /purchases/documents/{id}/pdf` — existing Laravel PDF compatibility endpoints remain available for issued documents. They are not the source for a new frontend PDF layout. Draft or cross-company documents are not rendered. Configure the private invoice-PDF storage disk on every API host.
- `POST /sales/documents/{id}/email` or `POST /purchases/documents/{id}/email` — existing manual document email route. It queues an email with a Laravel-generated PDF attachment, which may not match the frontend print preview. Uses the party email by default; optional JSON body `{ "email": "accounts@example.com" }` overrides it. Send an `Idempotency-Key` header (8–100 allowed characters). The response is `202` with a queued delivery record. Use this compatibility route only when a frontend-generated PDF is not required.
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
type,name,sku,description,unit_id,hsn_sac_code_id,tax_rate_id
product,Example Item,ITEM-001,Sample item,1,1,1
```

Product import creates a default item relation; IDs from another company are rejected. Imports create new records and do not update/merge existing records. SKU values are trimmed and compared case-insensitively across product and item-relation records for the selected company, including duplicate rows in the file. A conflict rejects the import with the offending spreadsheet row number; the import is all-or-nothing. The database does not yet enforce a single cross-table SKU namespace for direct database writes.

The backend creates a default variant automatically when a product is created through `POST /products` or product CSV/XLSX import. There are no registered variant CRUD routes and no variant seeder. Use the returned default variant ID for price-list entries and catalog-based document lines; the standard product endpoint does not accept a caller-provided SKU or variant array.

### Delivery status

- `GET /sales/documents/{id}/shares` and `GET /purchases/documents/{id}/shares` — return cursor-paginated delivery records with `queued`, `sent`, or `failed` status. The email-send endpoint returns a delivery ID immediately; poll this endpoint to refresh its status.

### Tally voucher export

`GET /data-exchange/export/tally.xml?from_date=2026-04-01&to_date=2026-04-30&legal_entity_id={id}` streams posted vouchers backed by issued invoices/returns as Tally XML. The optional entity filter must belong to the selected company; when supplied, only that entity's vouchers are exported. The export is read-only, limited to 367 calendar days, and includes the accounts and debit/credit amounts from the posted accounting journal. `VOUCHERNUMBER` remains the document number; `NARRATION` includes the legal-entity ID/name and GSTIN when available, followed by a length-limited note. XML special characters are escaped. Review ledger-name and voucher-type mappings in a Tally test company before importing; this does not connect to or write into Tally.

Shopify/WooCommerce synchronization is optional in the audit and is not included in this phase; no storefront credentials, product mapping, or order-sync rules were supplied. The existing Sanctum REST API remains the supported integration surface.

## 11. Phase 9 hardening

Hardening is enforced by the API; frontend checks are additional UX, not a replacement for server controls.

- **Tenant-aware rate limits:** requests with `X-Company-ID` are limited to 120 per minute per user/company and 600 total per minute per user. Authenticated requests without a company context are limited to 120 per minute; unauthenticated requests are limited to 120 per IP. Named limits separately cap auth (6/minute), GST lookups (60/minute), finance writes (60/minute), member/account security (10/minute), imports (10/minute), exports/downloads/share reads (60/minute), and outbound messages (10/minute). Respect `429` and its `Retry-After` seconds header, debounce GST lookups and polling, and do not automatically retry writes.
- **Private API responses:** API responses default to `Cache-Control: private, no-store`; the three master-data list/detail endpoints use private conditional ETag revalidation only. Do not store authenticated response bodies in a shared browser, proxy, or service-worker cache. If the frontend uses an in-memory query cache, include the selected company ID in each key and clear company data on company switch and logout.
- **Conditional masters:** Keep each master endpoint's ETag with its company-scoped query entry, send `If-None-Match` on refresh, and retain the existing data on `304`. Treat create/update/delete as invalidating the affected entry; never reuse one company's ETag for another company.
- **Report and PDF caching:** Compliance report results are cached server-side for up to five minutes, separately per company, report, period, and cursor; issuing an invoice/return invalidates that company's report cache. Issued-invoice PDFs are generated on first request and reused from private storage. Continue treating report totals and PDFs as sensitive company data; these API responses remain `no-store`.
- **Security and diagnostics:** API responses include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and a generated `X-Request-ID`. Include that ID in support reports. Do not send tokens in URLs or include tokens, passwords, or financial payloads in client logs.
- **Query and server load:** development and test environments throw on accidental lazy-loaded relations so missing eager loads are found before deployment. Keep lists paginated (`per_page` max 100), use bounded report periods, and let queued email/payment tasks finish in workers rather than retrying them rapidly from the UI.
- **Deployment boundary:** TLS, request-body limits, response compression, Redis-backed cache/session/queue stores, and worker supervision are deployment responsibilities. Production must set `APP_DEBUG=false`; the API does not expose a diagnostic endpoint containing environment or infrastructure details.

## 12. End-to-end data handoff

Use the API response IDs as the foreign-key values in later requests; do not hardcode the sample IDs in this guide.

1. **Session and tenant context:** login/register -> save `access_token` and selected `company.id` -> attach `Authorization` and `X-Company-ID`.
2. **Form reference data:** call `/gst/states`, `/masters/units`, `/masters/hsn-sac-codes`, and `/masters/tax-rates` as required. Use each option's `id` in later forms and the state `code` as the state value.
3. **Product setup:** create a service item through `POST /products` using its supported fields, or import product/service records using the CSV/XLSX contract. Retain the record ID and use its detail response to retrieve the generated default item ID for pricing and catalog-based document lines.
4. **Party setup:** create/update a party with billing and/or shipping addresses. Keep its `id` for subsequent party detail/edit screens.
5. **Pricing:** create a price list and use the generated default item IDs as `items[].variant_id`; alternatively post them later to `/price-lists/{id}/items`. Fetch item rows from that paginated route.
6. **Mutations:** after create/update, use the returned `data` object to refresh local state; after `204`, remove the row locally or refresh its page. For an upsert response that returns a paginator, refresh the affected list/page.
7. **Sales and purchases:** create an invoice draft from a selected party, financial year, product variant, and tax master; issue it only after review. Use the returned document totals and journal link in the detail view. Convert an issued invoice to a return/credit/debit note rather than editing or cancelling its posted accounting entry.
8. **Payments:** record a receipt/payment against issued invoices; keep any remainder as an advance and allocate it later. Refresh the invoice's `paid_amount`/`balance`, payment history, and aging report from the API after successful posting.

Suggested frontend query/cache keys should include the selected company ID, for example `["products", companyId, filters, page]`; clear or replace company-scoped cached data when the user switches companies or logs out. Debounce prefix-search input and wait until it has at least two characters before sending `q`. Avoid issuing a request for every keystroke.

## 13. Roles and UI access

The API enforces permissions even if the UI hides controls. Use the company-specific `role` and `permissions` returned in login or `/auth/me` for UI gating, and handle `403` responses. `GET /permissions` is only the global permission catalogue, not the caller's effective permissions.

| Role         | Company data                                                                                                                                                                                                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `super_admin` | Read/manage company, members, branches, financial years, masters, Phase 2 records, accounts, journals, sales/purchases, payments, compliance, document output, data import/export, reminders, period locks, and audit history; super-admin role changes require current-password confirmation; cannot leave company without a super admin |
| `admin`       | Manage company data and members below the super-admin level; cannot grant the `super_admin` role, modify/remove super admins, or reset a super admin's password |
| `accountant`  | Read company, branches, financial years, masters, Phase 2 records, accounts, journals, sales/purchases, payments, compliance, document output, data exports, and reports; can manage accounting, sales/purchases, payments, compliance, document email, data import, and reminders; requests approval for issues/posts/payments when approvals are enabled |

`POST /auth/password/change` lets a signed-in user change their password. Company members with `members.manage` can call `POST /members/{userId}/password/reset` to issue a temporary password and set `must_change_password`, except owner targets; owners must use authenticated password change. There is no self-service "Forgot password" endpoint or public password-reset token flow. The current registration password rule is at least eight characters with uppercase and lowercase letters, numbers, and symbols; login accepts the existing password and does not expose a separate policy description endpoint.

## 14. Recommended frontend flow

1. Register or log in, then keep the returned token according to the frontend's security policy.
2. Load `/auth/me`; let the user select a company if they belong to multiple.
3. For the selected company, load required reference data (states, units, HSN/SAC codes, tax rates) and paginated lists as the user visits screens.
4. Create masters before product/service records that reference them; create or import those records before adding price-list items.
5. On submit, show server validation errors next to fields and keep entered values.
6. On logout, call `/auth/logout` and clear the client session.
7. For payment screens, show current invoice balance before allocation, send a unique idempotency key per payment action, and display posted/unallocated balances from the response. Use the queued reminder endpoint for email reminders rather than sending emails from the browser.
8. For compliance screens, request reports only for the selected date range and show that GSTR-3B values are estimates. Show compliance payloads as "prepared, not submitted" until a configured provider actually confirms an IRN/e-way bill.
9. For output, open authenticated PDF routes with the bearer token; show email delivery as queued until its status is `sent` by polling the document `/shares` endpoint; treat WhatsApp as a user-initiated external link. For CSV/XLSX imports, keep the selected file and display row errors from `422` without assuming partial imports.
10. For GST documents, load the document's `financial_year.legal_entity`, party, place of supply, and document response before rendering the frontend PDF. Do not use the company-level seller logo when the document legal entity has no logo; omit the image cleanly. The legacy single-entity logo exception is awaiting owner approval. Keep the frontend PDF layout shared across Tax Invoice, Quotation, Proforma, and Journal Voucher.

The importable Phase 2 request sequence for Postman is in [the Phase 2 collection](postman/phase2-masters.postman_collection.json); Phase 3 requests are in [the Phase 3 collection](postman/phase3-accounting.postman_collection.json), Phase 4 requests are in [the Phase 4 collection](postman/phase4-sales-purchases.postman_collection.json), Phase 5 requests are in [the Phase 5 collection](postman/phase5-payments.postman_collection.json), Phase 7 requests are in [the Phase 7 collection](postman/phase7-compliance.postman_collection.json), and Phase 8 outputs can be tested using the API endpoints above and the [Phase 8 collection](postman/phase8-output-integrations.postman_collection.json). See [README.md](README.md) for running the Laravel API.

## 15. Comparison gaps and contract decisions

This section reconciles the frontend/API comparison with the code currently in this repository. “Current” describes implemented behavior; “needed/proposed” is a backend contract or deployment decision, not a feature the frontend can call today. The backend owner should confirm any different contract and update this guide when it ships.

### Revised comparison status and implementation priority

Several authentication and finance contracts have shipped since the earlier comparison. Remaining work includes production policy and deployment decisions; this section distinguishes those from implemented behavior:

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

7. **Login protection/audit integrity — partly implemented.** Login/register are throttled at six requests per minute, and failed sign-in attempts increment a per-account counter with account lockout after the configured threshold; administrators are subject to the same lockout as other accounts. Login success, login failure, logout, password changes, token revocation, and account lockout are audited. The `/audit-logs` endpoint reads records scoped to the selected company; successful login is recorded without a company ID and therefore is not part of that company list. The audit table includes previous-hash and chain-hash fields, and database triggers prohibit updates/deletes on SQLite and MySQL; backend/security owners should still verify chain guarantees and define retention and operational verification.

### P1: product and API contracts

8. **Password management — password change and member reset implemented; self-service reset unresolved.** `POST /auth/password/change` requires `current_password`, `password`, and `password_confirmation`; the new password must be at least eight characters with uppercase and lowercase letters, numbers, and symbols. The current token remains active and other tokens are revoked. `POST /members/{userId}/password/reset`, available with `members.manage`, generates a temporary password, forces the next password change, revokes the member's tokens, and emails the temporary password, but does not permit resetting a super admin. Super-admin role grants/changes/removals require JSON `current_password`; failures return the same generic 422 message and count toward the shared account lockout. Five confirmation attempts within ten minutes are rate-limited per user; account lockout occurs after five combined login/confirmation failures and lasts 15 minutes. Do not build a self-service forgotten-password flow until a reset-request/confirmation contract is implemented.

9. **OpenAPI — a repository spec and `/api/v1/openapi.json` route are present.** The frontend can retrieve or inspect `resources/openapi.json`, but confirm it remains synchronized with route changes and covers companies, masters, parties, nullable fields, enums, pagination, and the agreed error schema. Do not assume generated client types exist unless this specification is explicitly used by a build step.

10. **Maker-checker — API workflow implemented; frontend actions remain to be built.** `GET /approvals`, `POST /approvals/{approval}/approve`, and `POST /approvals/{approval}/reject` are registered. `approval.view`, `approval.review`, and `payment.release` gate these actions. Pending accountant payment requests, document issues, and standalone journal posts do not affect posted financial data until approved. Current company roles are `super_admin`, `admin`, and `accountant`; super admins and admins issue/post/pay directly and can review accountant requests. Trading documents retain `draft`, `issued`, and `cancelled` statuses; journals use `draft` and `posted`.

11. **Legal entities/GSTIN mapping — separate entity layer and routes implemented.** Use the company-scoped `/legal-entities` resource to manage legal names, optional GSTIN, contact/address data, state, postal code, and currency. Legal entities can own branches and financial years and are available as a dashboard filter. A legal entity's GSTIN is optional; the primary entity cannot be deleted or deactivated. The frontend can build the entity selector against these routes.

12. **Deployment boundary — partly documented, partly unresolved.** The API adds security headers and a request ID to API responses; this does not establish headers for the SPA HTML. SPA/API same-origin hosting through Nginx is a deployment choice, not guaranteed by this API; if origins differ, configure an explicit CORS allow-list. Deployment must confirm TLS/internal-CA arrangements, `APP_DEBUG=false`, and suitable CSP/HSTS/frame/content-type/referrer/permissions headers on the SPA itself. Sales and purchase PDF routes are authenticated, company-scoped routes requiring bearer and company headers; the frontend can download them as blobs. Export routes are similarly authenticated and company-scoped.

### P2: before go-live or later phases

13. **Session visibility — bearer-token session controls implemented.** `GET /auth/sessions` lists active sessions; `DELETE /auth/sessions/{tokenId}` revokes one of the signed-in user's tokens, and `DELETE /auth/sessions` revokes all other sessions. Login is also subject to a configurable concurrent-session limit. Sanctum bearer-token behavior is the supported client contract; cookie-based stateful SPA authentication is not documented. Any switch to HttpOnly cookies requires a backend contract update.

14. **Dashboard/executive summary — partial implementation delivered; unsupported feeds remain unavailable.** The current `/dashboard/summary` contract is documented below. Reconciliation exceptions, cash flow, attention items, normalized recent activity, and compliance obligations are still unsupported; do not describe the dashboard or executive view as fully live.

15. **Journal voucher name — backend contract update required.** The current journal API does not document a voucher `name` field. The frontend now submits a required `name` (up to 100 characters) on create/update and expects it in list/detail responses. The backend must persist and return this field before voucher names can reliably survive reloads.

#### Current dashboard/executive summary implementation (Phase 3)

`GET /api/v1/dashboard/summary` keeps its existing path and top-level response keys. It requires authentication, a valid selected `X-Company-ID` membership/scoped token, and `accounting.report.view`. Each widget checks its existing company permission before querying: sales uses `sales.view`; receivables requires `payment.view` + `sales.view`; payables requires `payment.view` + `purchase.view`; collections requires `payment.view` + `sales.view`; cash position requires `payment.view` + `accounting.report.view`; GST estimate requires `compliance.view` + `sales.view` + `purchase.view`; customer credits requires `sales.view` + `party.view`; top customers requires `payment.view` + `party.view`; pending approvals requires `approval.view`. Unauthorized widgets return `value: null`, `available: false`, and `reason: "permission_required"`; legacy aliases are null where access is denied.

Optional query parameters:

| Parameter | Behavior |
|---|---|
| `from_date` | Inclusive period start; defaults to the first day of the company-local current month. |
| `to_date` | Inclusive period end; defaults to `as_of_date`. |
| `as_of_date` | Defaults to today in the company's effective IANA timezone; null/empty legacy settings use `Asia/Kolkata`. Future dates are rejected. |
| `financial_year_id` | Must belong to the selected company (and selected legal entity, if supplied); all three dates must fall within that FY. |
| `include_all_financial_years` | Strict boolean, default `false`; `true` permits a period crossing FY boundaries and cannot be combined with `financial_year_id`. |
| `legal_entity_id` | Must belong to the selected company; limits available FYs and associated source queries. |

`from_date <= to_date <= as_of_date` is required. Invalid dates, incompatible selectors, out-of-year dates, and a trend with more than 366 buckets return 422. When no FY exists, empty seeded companies continue to return a valid empty response for compatibility. Selected FY filters period-flow queries; balance queries include all relevant company FYs through `as_of_date`.

The existing top-level `as_of_date`, `period`, `legal_entity_id`, `receivables`, `payables`, `cash_position`, `collections`, `estimated_gst_liability`, and `pending_approvals` remain. Additive `meta` includes selected `company_id`, company `currency` and effective `timezone`, exact dates, selected `financial_year_id` and its name/range (or `null`), `include_all_financial_years`, comparison period, and UTC `generated_at`. The effective timezone is the stored company IANA value, or `Asia/Kolkata` when a legacy/null/empty value is encountered; this same value determines default dates and is returned in metadata. Money is serialized as decimal strings; counts are integers. Each canonical `metrics` entry carries `value`, `available`, `metric_type`, currency, and period or as-of date. A real zero is available zero; unsupported or unauthorized data is never converted to zero.

Implemented metric keys are `billed_sales`, `tax_collected` (display label **Tax on sales**), `total_invoiced`, `collections`, `customer_advances`, `customer_credits`, `receivables`, `payables`, `overdue_receivables`, `receivables_no_due_date`, `cash_position`, `estimated_gst_liability`, `draft_invoices`, `receivables_aging`, `payables_aging`, `revenue_trend`, `collections_trend`, `top_customers`, and `pending_approvals`. Aging returns `current`, `1_30`, `31_60`, `61_90`, and `over_90` buckets with invoice counts and exact amounts. Trend rows include inclusive `period_start`/`period_end` and amounts; bucket size is daily through 31 days, weekly (Monday-start) through 186 days, monthly thereafter, with zero-filled periods and a 366-row cap. Comparisons use the immediately preceding equal-length period. Missing prior data, zero baseline, and negative baseline are represented as unavailable comparison reasons rather than fabricated percentages.

Calculation semantics:

- Billed sales is ex-tax `subtotal` from issued documents with posted journals: sales invoices less returns/credit notes in their own `document_date` periods. Drafts and non-accounting documents are excluded. The codebase has no sales debit-note type. `total_invoiced` applies the same signed document set to `grand_total`; the established TDS/TCS/reverse-charge adjustments remain part of that total.
- Sales tax components (CGST/SGST/IGST/cess) are net tax charged on those posted sales documents by `document_date`; this is not cash collected. Display it as “Tax on sales.”
- Collections are posted receipts by `payment_date`, including unallocated receipts. Customer advances are separately reported; credit notes are separately reported and do not reduce invoice balances because no credit-note allocation source exists.
- Receivables/payables and aging use issued invoices' `grand_total` less posted allocations through `as_of_date`. Missing `due_date` uses `document_date`, matching `/payments/outstanding-aging`; those balances have a separate `receivables_no_due_date` metric and still occupy the matching aging bucket. The effective date also drives overdue: a missing due date is overdue when its document date is before `as_of_date`; due today is current, not overdue.
- Cash position sums posted journal lines through `as_of_date` on accounts linked to company payment methods. The source does not identify internal transfers, so no cash-flow series is exposed.
- `estimated_gst_liability` remains an estimate only, sourced from issued sales/purchase invoice tax totals through `as_of_date`. It does not net returns/credit notes or calculate input-tax eligibility, statutory set-off, or a filing amount; it is not a filed or final liability.

The following canonical entries are explicitly `not_supported`, not zero: `cash_flow` (no reliable internal-transfer classifier), `attention_items` (no authoritative feed), `recent_activity` (no normalized authorized action/outcome feed), `reconciliation_exceptions` (no bank-reconciliation exception source/route), and `compliance_items` (due dates/owners/status obligations are not modeled). No item may be labeled “filed” without authoritative backend confirmation. The remaining fields in the executive mock screens therefore still require backend sources.

#### Historical dashboard contract proposal and decision record (superseded by current implementation above)

#### Proposed dashboard/executive response — pending approval; not implemented

The following contract reflects the finance rules supplied on 2026-11-27. It is a proposal only. The existing endpoint remains the compatibility baseline until its response-shape and semantic changes are approved and implemented.

Request example:

```text
GET /api/v1/dashboard/summary?from_date=2026-04-30&to_date=2026-04-30&as_of_date=2026-04-30&financial_year_id=42
Authorization: Bearer {token}
X-Company-ID: 7
```

Optional filters are existing `from_date`, `as_of_date`, `legal_entity_id`, plus `to_date`, `financial_year_id`, and `include_all_financial_years`. All new parameters are optional. Date inputs are `YYYY-MM-DD`; ranges are inclusive. `to_date` defaults to `as_of_date`. `as_of_date` cannot be in the future. The optional `include_all_financial_years` is a strict boolean, default false; it cannot be combined with `financial_year_id`. With a selected `financial_year_id`, every supplied date must be inside that company-owned financial year or return 422. With neither selector nor flag, use the current financial year by company-local date and reject out-of-year dates with a 422 that identifies `include_all_financial_years=true`. With `include_all_financial_years=true`, ranges may cross financial years. Invalid dates, from-after-to, future as-of, and incompatible selectors return 422; never clamp silently.

Trend buckets: daily for ranges up to 31 days, weekly (Monday start) up to 186 days, monthly for longer ranges; zero-fill empty buckets and reject any request whose generated trend exceeds 366 buckets. Boundaries use the company's timezone, but date-only sales/payment/journal fields are never timezone-shifted. The comparison period is the immediately preceding equal-length range. If it contains no posted data or predates the first financial year, the comparison is `no_data_in_period`. For an available comparison, absolute change remains available; percentage change is unavailable with `zero_baseline` if the prior amount is zero/absent and `negative_baseline` if it is negative. Never emit zero/100%, infinity, or NaN as a substitute for an undefined percentage. Prior-year same-dates comparison is not included.

Rule summary:

| Request | Proposed behavior |
|---|---|
| no year ID, no all-years flag | Current financial year by company timezone; all dates must fit, else 422 |
| `financial_year_id` supplied | Dates must fit that selected company's year, else 422 |
| `include_all_financial_years=true` | Cross-year dates allowed |
| year ID and all-years flag together | 422 |
| `include_all_financial_years` not a boolean | 422 |
| `as_of_date` future, dates reversed, or date outside selected FY | 422; no clamping |

Example requests:

```text
GET /api/v1/dashboard/summary?from_date=2026-04-01&to_date=2026-06-30&as_of_date=2026-06-30
GET /api/v1/dashboard/summary?from_date=2027-03-30&to_date=2027-04-02&as_of_date=2027-04-02&include_all_financial_years=true
GET /api/v1/dashboard/summary?from_date=2027-03-30&to_date=2027-04-02&financial_year_id=42
```

The second request crosses April 1 under the all-years selector. The third returns 422 if either endpoint is outside financial year 42.

Each canonical entry in `metrics` uses this shape:

```json
{
  "available_flow_example": {
    "value": "<exact decimal string, integer, array, or object>",
    "available": true,
    "metric_type": "flow",
    "period": {"from_date": "2026-04-01", "to_date": "2026-04-30"},
    "currency": "INR"
  },
  "available_balance_example": {
    "value": "<exact decimal string, integer, array, or object>",
    "available": true,
    "metric_type": "balance",
    "as_of_date": "2026-04-30",
    "currency": "INR"
  },
  "unavailable_example": {
    "value": null,
    "available": false,
    "reason": "permission_required",
    "metric_type": "flow",
    "period": {"from_date": "2026-04-01", "to_date": "2026-04-30"}
  }
}
```

Money remains exact decimal strings; counts remain integers. The fixed unavailable reason codes are `permission_required`, `not_supported`, `no_data_in_period`, `currency_mixed`, `forbidden_scope`, `zero_baseline`, and `negative_baseline`. A real zero is available (`{"value": 0, "available": true}`); unsupported and unauthorized metrics have no value. `no_data_in_period` means no posted rows in the comparison period; zero/negative-baseline codes mean data exists but percentage change is mathematically undefined. Comparison entries use the same availability wrapper. For an available comparison, `value` contains previous-period dates, previous amount/count, absolute change, percentage-change wrapper, and direction; absolute change may remain available when the percentage wrapper is unavailable.

The proposed permission matrix keeps the existing `accounting.report.view` route gate and checks each widget's company-scoped permission before running its queries:

| Metric/widget | Required existing company permission(s) |
|---|---|
| Sales (excl. tax), total invoiced, sales-tax-by-type and revenue trend; draft invoices | `sales.view` |
| Receivables, payables, overdue receivables, no-due-date invoices, aging, collections, customer advances and collections trend | `payment.view` and `sales.view` |
| Customer credits from issued sales credit notes/returns | `sales.view` and `party.view` |
| Cash position and cash-flow trend | `accounting.report.view` and `payment.view` |
| Estimated GST (sales/purchase tax source) | `compliance.view`, `sales.view`, and `purchase.view` |
| Pending approvals | `approval.view` |
| Recent activity | `audit.view` |
| Top customers (balances and party names) | `payment.view` and `party.view` |
| Compliance obligations | `compliance.view`; currently unavailable because due-date/owner obligations are not stored |
| Attention items | All permissions for contributing domains; currently unavailable because no attention feed exists |
| Reconciliation exceptions | `accounting.view`; currently unavailable because no bank-reconciliation exception source/route exists |

Combined metrics may not include a source domain unless the caller has every permission listed for that metric. `not_supported` takes precedence for data that the backend cannot produce. Company membership and scoped-token authorization are checked for every request and source query. Do not infer metrics in the browser or from other widgets.

Every `metrics.*` wrapper includes `currency` and `metric_type` plus `period` (flows) or `as_of_date` (balances). The top-level `meta` repeats the selected range/company currency/timezone for convenient display. Metric classification:

| Metric | Type / reference date |
|---|---|
| `billed_sales`, `tax_collected`, `total_invoiced`, `collections`, `revenue_trend`, `collections_trend` | `flow`, selected period |
| `receivables`, `payables`, `overdue_receivables`, `receivables_no_due_date`, `receivables_aging`, `payables_aging`, `customer_advances`, `customer_credits`, `cash_position`, `top_customers` | `balance`, `as_of_date` |
| `draft_invoices`, `pending_approvals`, `reconciliation_exceptions`, `attention_items`, `compliance_items` | `balance`, `as_of_date` |
| `cash_flow` | `flow`, selected period |
| `recent_activity` | `flow`, selected period |

The proposed metric meanings and frontend labels are:

- **Sales (excl. tax):** sum `subtotal` for issued sales invoices and supported sales returns/credit notes, less the latter in their own document-date period. Issued documents with posted accounting journals count; drafts, cancelled, quotations, estimates, proformas, sales orders, and delivery challans do not. In the current implementation, `subtotal` is the sum of each line's taxable amount after its line-level percentage discount and before tax. Returns created from an invoice copy source-line discount snapshots. There is no document-level discount field. The backend currently has no `sales_debit_note` document type, so debit notes are unavailable until one exists.
- **Tax collected:** proposed field is tax charged on the included issued sales documents, not cash receipts of tax. Return CGST, SGST, and IGST separately, and cess separately if included; credit/return tax reduces the same component in its document-date period. “Tax collected” may mislead users because this is invoiced tax, not cash-collected tax; approval is needed to use “Tax on sales” instead or retain the requested label with explanatory text.
- **Total invoiced (incl. tax):** separate metric: sum `grand_total` on the same included documents, with returns/credit notes subtracted in their own periods. Never add it to or compare it against ex-tax billed sales.
- Existing receivables, overdue and aging use `grand_total` less posted allocations; collection comparisons use posted receipt amounts by `payment_date`. Base-currency money carries the company currency in response metadata and/or each metric wrapper.
- `subtotal` is after line-level percentage discounts have been applied and before tax. Gross quantity × unit price is reduced by the line's `discount_percent`, then taxable amount is calculated. No separate document-level discount is stored.
- **Round-off and total identity:** there is no `round_off` column or separate round-off amount, and no document-level discount total. The current server computes `grand_total = subtotal + CGST + SGST + IGST + cess - reverse-charge tax (when applicable) - TDS + TCS`. Thus `subtotal + tax + round_off = grand_total` is not a valid invariant for every current document. To meet that simpler identity, define tax as including cess and restrict test documents to cases without reverse charge, TDS, or TCS; otherwise test the exact expanded formula. The request to include a rounded total cannot be satisfied by an explicit round-off field until one is added; no schema change has been approved.
- Collections use posted receipts by `payment_date`; unallocated receipt advances are included in collections and separately exposed as customer advances. Failed, pending-approval, and review-only payments are excluded.
- **Customer credit:** total `grand_total` of issued sales credit notes/returns by party as of date. `source_document_id` is reference-only and never reduces invoice outstanding, aging, or collections. The current allocation service cannot allocate credit notes. Frontend must not subtract customer credit from invoice balances. A future minimal allocation design should link credit note, invoice, amount and date, post through ledger, and enforce idempotency and approval rules.
- **Overdue receivables:** issued sales invoices with positive `grand_total`-based outstanding after posted allocations and a non-null `due_date` earlier than company-local as-of date. Due today is not overdue; missing due date is excluded and reported separately as `no_due_date`. Include amount, invoice count, and aging buckets. Payables overdue is not part of this KPI. **Conflict needing approval:** `/payments/outstanding-aging` currently substitutes `document_date` for missing due dates, so its overdue buckets will disagree with this rule for invoices without due dates. Preserving that endpoint's behavior conflicts with “must always agree”; choose whether to change its missing-due-date logic or keep dashboard overdue unavailable / revise the no-due-date rule. Unallocated credit does not reduce overdue.
- Balances (receivables, payables, overdue, cash/bank, customer credit) are as-of balances from all relevant posted source records through `as_of_date`, irrespective of selected FY. Receivables/customer credit come from documents plus posted allocations; cash comes from posted journal lines. Do not sum ledger receivable control totals together with document balances. Flows (sales, total invoiced, tax, receipts and cash movement) are period flows. Include `metric_type: "balance" | "flow"` and the appropriate `as_of_date` or period in wrappers; balance comparisons are at the prior period end, flow comparisons are over the preceding equal-length period.
- Cash position/cash flow use posted journal lines for accounts linked to payment methods. Transfers between own cash/bank accounts must not count as external cash in/out. The repository has no explicit cash-transfer model/flag; a rule to reliably classify transfers needs approval. Until a trustworthy source/rule exists, cash-flow series should be unavailable rather than counting transfers as real receipts/payments. Cash position can still use net posted journal balance in the qualifying account set.
- The legacy `estimated_gst_liability` retains its existing label and remains explicitly an estimate, never a filing/final-liability figure. Its current source is issued sales/purchase invoice tax totals through `as_of_date`; it does not calculate eligibility, statutory set-off, or return/credit-note adjustments.
- Compliance due dates/owners, attention items, and reconciliation exceptions return `not_supported` until authoritative records/routes exist. The current compliance table stores prepared, not-submitted payloads only.
- **Currency assumption, pending business verification:** no record-level currency exists. All current documents, payments and journals are interpreted as company base currency (INR in current deployment); no currency columns or conversion are part of this phase. Return base currency explicitly in metadata and/or wrappers. Keep the wrapper extensible for a future `currency_mixed` reason; add currency columns/backfill only in separately approved Phase 3B.

Required focused test matrix after approval:

- Sales: domestic taxable invoice, zero-tax invoice, discounted invoice, credit note/return, draft/cancelled exclusion, tax components and total-invoiced separation; prove subtotal equals the sales ledger revenue total and tax amounts reconcile to ledger tax accounts.
- Totals: test line discount occurs before tax; test tax rounding and exact `grand_total` formula. A standalone round-off test cannot be represented until the schema has a round-off field; do not infer one from unrelated adjustments.
- Credit: note against paid invoice, note against unpaid invoice, and standalone note; invoice balance/aging stay unchanged and customer credit is shown separately.
- Receivables: overdue due-yesterday, due-today, partially/fully paid, cancelled, no due date and previous-FY unpaid invoice; compare totals and buckets with `/payments/outstanding-aging` once its no-due-date behavior is resolved.
- Collections: posted receipts, unallocated advances, approved/posted, pending approval, failed, and needs-review events; mixed-month/quarter periods and exact decimal totals.
- Periods: month/quarter ranges, current-year default, selected year and outside-year 422, cross-year with flag, flag/year conflict, invalid non-boolean flag, leap-year, 366-bucket cap, zero-filled trend, no prior data, zero/negative comparison baselines.
- Access/scope: route gate; report-only user gets permission-required metrics; sales-only addition exposes sales but not payment values; owner gets authorized widgets; wrong-company scoped token/membership denied; forbidden values absent from aliases, comparisons, and trends.
- Currency/timezone: include base-currency metadata; verify current INR assumption against business data; invalid IANA timezone rejected; owner/company.manage update audited; local today/bucket boundary tests at 23:30 and 00:30 in different timezones; date-only value for the 31st remains in that month and no stored financial record changes.
- Balance reconciliation: as-of receivables and cash equal prior opening balance plus period movements without double-counting ledger control balances and source documents; verify previous-year unpaid invoice and year-boundary behavior.

Existing response (empty dataset; current implementation, request with `as_of_date=2026-04-30` and `from_date=2026-04-30`):

```json
{
  "as_of_date": "2026-04-30",
  "period": {
    "from_date": "2026-04-30",
    "to_date": "2026-04-30"
  },
  "legal_entity_id": null,
  "receivables": {
    "outstanding_amount": "0.00",
    "overdue_amount": "0.00",
    "invoice_count": 0
  },
  "payables": {
    "outstanding_amount": "0.00",
    "overdue_amount": "0.00",
    "invoice_count": 0
  },
  "cash_position": "0.00",
  "collections": {
    "receipts": "0.00",
    "payments": "0.00"
  },
  "estimated_gst_liability": "0.00",
  "pending_approvals": 0
}
```

Proposed response after implementation (illustrative empty period; caller is an owner with all listed permissions; company 7, financial year 42, INR; no current-period or prior-period postings). Existing top-level keys remain aliases for compatibility when authorized; `meta` and canonical `metrics` are additive:

```json
{
  "as_of_date": "2026-04-30",
  "period": {
    "from_date": "2026-04-30",
    "to_date": "2026-04-30"
  },
  "legal_entity_id": null,
  "receivables": {
    "outstanding_amount": "0.00",
    "overdue_amount": "0.00",
    "invoice_count": 0
  },
  "payables": {
    "outstanding_amount": "0.00",
    "overdue_amount": "0.00",
    "invoice_count": 0
  },
  "cash_position": "0.00",
  "collections": {
    "receipts": "0.00",
    "payments": "0.00"
  },
  "estimated_gst_liability": "0.00",
  "pending_approvals": 0,
  "meta": {
    "company_id": 7,
    "currency": "INR",
    "timezone": "Asia/Kolkata",
    "from_date": "2026-04-30",
    "to_date": "2026-04-30",
    "as_of_date": "2026-04-30",
    "financial_year_id": 42,
    "comparison_period": {
      "from_date": "2026-04-29",
      "to_date": "2026-04-29"
    },
    "generated_at": "2026-11-27T10:41:55Z"
  },
  "metrics": {
    "billed_sales": {
      "value": {
        "amount": "0.00",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "tax_collected": {
      "value": {
        "cgst": "0.00",
        "sgst": "0.00",
        "igst": "0.00",
        "cess": "0.00",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "total_invoiced": {
      "value": {
        "amount": "0.00",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "collections": {
      "value": {
        "amount": "0.00",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "customer_advances": {
      "value": {
        "amount": "0.00",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "customer_credits": {
      "value": {
        "amount": "0.00",
        "basis": "Issued sales credit notes/returns by party; never netted against invoice balances.",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "receivables": {
      "value": {
        "outstanding_amount": "0.00",
        "overdue_amount": "0.00",
        "invoice_count": 0,
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "payables": {
      "value": {
        "outstanding_amount": "0.00",
        "overdue_amount": "0.00",
        "invoice_count": 0,
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "overdue_receivables": {
      "value": {
        "amount": "0.00",
        "invoice_count": 0,
        "aging": [
          {"bucket": "1_30", "invoice_count": 0, "amount": "0.00"},
          {"bucket": "31_60", "invoice_count": 0, "amount": "0.00"},
          {"bucket": "61_90", "invoice_count": 0, "amount": "0.00"},
          {"bucket": "over_90", "invoice_count": 0, "amount": "0.00"}
        ],
        "no_due_date": {
          "amount": "0.00",
          "invoice_count": 0
        },
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "cash_position": {
      "value": {
        "amount": "0.00",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "estimated_gst_liability": {
      "value": {
        "amount": "0.00",
        "basis": "Issued sales/purchase invoice tax totals through as_of_date; estimate only.",
        "as_of_date": "2026-04-30",
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "draft_invoices": {
      "value": {
        "count": 0,
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    },
    "receivables_no_due_date": {
      "value": {
        "amount": "0.00",
        "invoice_count": 0
      },
      "available": true
    },
    "reconciliation_exceptions": {
      "value": null,
      "available": false,
      "reason": "not_supported"
    },
    "receivables_aging": {
      "value": [
        {"bucket": "current", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "1_30", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "31_60", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "61_90", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "over_90", "invoice_count": 0, "amount": "0.00"}
      ],
      "available": true
    },
    "payables_aging": {
      "value": [
        {"bucket": "current", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "1_30", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "31_60", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "61_90", "invoice_count": 0, "amount": "0.00"},
        {"bucket": "over_90", "invoice_count": 0, "amount": "0.00"}
      ],
      "available": true
    },
    "cash_flow": {
      "value": null,
      "available": false,
      "reason": "not_supported"
    },
    "attention_items": {
      "value": null,
      "available": false,
      "reason": "not_supported"
    },
    "recent_activity": {
      "value": null,
      "available": false,
      "reason": "not_supported"
    },
    "revenue_trend": {
      "value": [
        {
          "period_start": "2026-04-30",
          "period_end": "2026-04-30",
          "billed_sales": {
            "value": {"amount": "0.00"},
            "available": true
          }
        }
      ],
      "available": true
    },
    "collections_trend": {
      "value": [
        {
          "period_start": "2026-04-30",
          "period_end": "2026-04-30",
          "collections": {
            "value": {"amount": "0.00", "customer_advances": "0.00"},
            "available": true
          }
        }
      ],
      "available": true
    },
    "top_customers": {
      "value": [],
      "available": true
    },
    "compliance_items": {
      "value": null,
      "available": false,
      "reason": "not_supported"
    },
    "pending_approvals": {
      "value": {
        "count": 0,
        "comparison": {
          "value": null,
          "available": false,
          "reason": "no_data_in_period"
        }
      },
      "available": true
    }
  }
}
```

Proposed response for a member who has only the route permission `accounting.report.view`. Date/company metadata remains visible, but no domain amount, count, comparison, or trend data is returned:

```json
{
  "as_of_date": "2026-04-30",
  "period": {
    "from_date": "2026-04-30",
    "to_date": "2026-04-30"
  },
  "legal_entity_id": null,
  "receivables": {
    "outstanding_amount": null,
    "overdue_amount": null,
    "invoice_count": null
  },
  "payables": {
    "outstanding_amount": null,
    "overdue_amount": null,
    "invoice_count": null
  },
  "cash_position": null,
  "collections": {
    "receipts": null,
    "payments": null
  },
  "estimated_gst_liability": null,
  "pending_approvals": null,
  "meta": {
    "company_id": 7,
    "currency": "INR",
    "timezone": "Asia/Kolkata",
    "from_date": "2026-04-30",
    "to_date": "2026-04-30",
    "as_of_date": "2026-04-30",
    "financial_year_id": 42,
    "comparison_period": {
      "from_date": "2026-04-29",
      "to_date": "2026-04-29"
    },
    "generated_at": "2026-11-27T10:41:55Z"
  },
  "metrics": {
    "billed_sales": {"value": null, "available": false, "reason": "permission_required"},
    "collections": {"value": null, "available": false, "reason": "permission_required"},
    "customer_advances": {"value": null, "available": false, "reason": "permission_required"},
    "customer_credits": {"value": null, "available": false, "reason": "permission_required"},
    "receivables": {"value": null, "available": false, "reason": "permission_required"},
    "payables": {"value": null, "available": false, "reason": "permission_required"},
    "overdue_receivables": {"value": null, "available": false, "reason": "permission_required"},
    "receivables_no_due_date": {"value": null, "available": false, "reason": "permission_required"},
    "tax_collected": {"value": null, "available": false, "reason": "permission_required"},
    "total_invoiced": {"value": null, "available": false, "reason": "permission_required"},
    "cash_position": {"value": null, "available": false, "reason": "permission_required"},
    "estimated_gst_liability": {"value": null, "available": false, "reason": "permission_required"},
    "draft_invoices": {"value": null, "available": false, "reason": "permission_required"},
    "reconciliation_exceptions": {"value": null, "available": false, "reason": "permission_required"},
    "receivables_aging": {"value": null, "available": false, "reason": "permission_required"},
    "payables_aging": {"value": null, "available": false, "reason": "permission_required"},
    "cash_flow": {"value": null, "available": false, "reason": "permission_required"},
    "attention_items": {"value": null, "available": false, "reason": "permission_required"},
    "recent_activity": {"value": null, "available": false, "reason": "permission_required"},
    "revenue_trend": {"value": null, "available": false, "reason": "permission_required"},
    "collections_trend": {"value": null, "available": false, "reason": "permission_required"},
    "top_customers": {"value": null, "available": false, "reason": "permission_required"},
    "compliance_items": {"value": null, "available": false, "reason": "permission_required"},
    "pending_approvals": {"value": null, "available": false, "reason": "permission_required"}
  }
}
```

The example's **empty arrays and zero values are available** because their sources exist and the illustrated company has no matching records. They are not substitutes for unavailable data. For a caller with only `accounting.report.view`, every domain metric uses `permission_required` before querying; legacy aliases are null at their existing paths. For an authorized caller, a metric with no backend source returns `not_supported`. No hidden amount, count, comparison, or trend point may be emitted.

The owner approved the nullable legacy-alias behavior. Existing names/shapes remain for permitted users; new canonical `metrics` wrappers are additive. Unauthorized aliases become null to avoid leaking amounts/counts. The approved cash-position basis is payment-method-linked posted journal lines. All monetary values are in company base currency, exposed via `meta.currency`. The following decisions remain before implementation: how overdue can exclude no-due-date invoices while matching the existing aging endpoint; whether “Tax collected” should instead be labeled “Tax on sales”; how to test round-off when no round-off field exists and grand totals include TDS/TCS/reverse-charge adjustments; and how to identify internal cash transfers so cash-flow values do not overstate cash movement. See the approval gate in `AUDIT_REPORT.md`.

Every canonical metric wrapper will also identify `metric_type: "balance" | "flow"`, its `as_of_date` or selected period, and currency. The displayed aliases remain as they are for callers who have permission; metadata is additive.

Company timezone migration preview (complete; not created or run):

```php
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('companies', function (Blueprint $table): void {
            $table->string('timezone', 64)->default('Asia/Kolkata');
        });
    }

    public function down(): void
    {
        Schema::table('companies', function (Blueprint $table): void {
            $table->dropColumn('timezone');
        });
    }
};
```

Only the isolated SQLite test database may run this migration after approval; do not run it on a persistent database.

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
- [Phase 7 — Compliance](postman/phase7-compliance.postman_collection.json)
- [Phase 8 — Output and integrations](postman/phase8-output-integrations.postman_collection.json)

Provide a sanitized Postman environment separately. Never distribute `.env` files, production credentials, or live bearer tokens with the collections.


