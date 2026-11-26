# API contract notes

- Login is expected to return `access_token`, `user`, and `companies`; the frontend also validates optional nullable `expires_at` and `last_login_at` metadata. Login and `/auth/me` payloads are validated with Zod. Opaque numeric/string IDs are normalized to strings in the adapter.
- `/auth/me` is called when an authenticated session becomes active. Its `user` may include optional nullable `last_login_at`; a 401 ends the local session.
- `POST /auth/logout` is attempted during sign-out. Local session data, company caches, and active API requests are cleared even if the request fails.
- In the current run, `GET /gst/states` through the local Vite proxy returned HTTP 200 and `POST /auth/login` returned HTTP 401. No profile, logout, browser login, or company-scoped request was made.
- The current failed login prevents fresh confirmation of exact response metadata types, membership role/permission shapes, and server-side logout revocation. Do not infer these from examples in the API guide.
- A sanitized earlier field-presence check found an `/auth/me` key containing `mfa`, but its exact name and type were not captured. The key is metadata only and is not evidence of MFA enforcement. MFA is deferred by owner decision.
- `/permissions` is treated as a global catalogue, not a source of effective grants.
- Permission checks fail closed when the server has not yet returned membership-level permission data.

## Payments
- `GET /payments`: cursor response; filters `direction`, `party_id`, `status`, `from_date`, `to_date`, `per_page`.
- `GET /payments/{id}`: payment, optional journal and invoice allocations.
- `POST /payments/receipts`: body `financial_year_id`, `payment_date`, `party_id`, `account_id`, `payment_method`, `reference`, `amount`, optional `allocations[{document_id, amount}]`; header `Idempotency-Key`.
- `POST /payments/{id}/allocations`: body `financial_year_id`, `allocation_date`, `allocations[{document_id, amount}]`.
- `GET /payments/outstanding-aging`: cursor response; filters `direction=receivable`, `as_of_date`, `party_id`, `per_page`.
- `GET /accounts?type=asset&is_active=true&per_page=100`: deposit-account candidates.
- Money is a decimal string with at most two fractional digits.
- Confirmed payment method: `bank_transfer`.

## [TBC]
- Exact payment, journal and allocation field names beyond tolerant normalized fields.
- Whether receipt creation accepts `notes`.
- Exact account collection envelope returned by the deployed API.
