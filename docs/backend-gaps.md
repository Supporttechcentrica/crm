# Backend gaps and adapter notes

This document records the current feature gaps and the adapter strategy used by the frontend while the backend API evolves.

## Confirmed gaps

- MFA is deferred by owner decision; no MFA challenge, enrollment, recovery-code, or step-up flow is implemented. See [ADR 0007](./adr/0007-mfa-deferred.md).
- The live smoke observed login `expires_at: string`, login `last_login_at: string`, and `/auth/me` `user.last_login_at: string`. Null and absent values remain allowed by the frontend schemas.
- `/auth/me` returned `user.mfa_enabled: boolean`. This field is not evidence of MFA enforcement; MFA remains deferred by owner decision.
- Login and `/auth/me` company memberships include `role: string` and `permissions: array<string>`. `ServerPermissionSource` now validates grants against the frontend permission enum and fails closed for missing or unrecognized grants. The positive `/branches` request with the supplied member company ID returned HTTP 200. Cross-company rejection and live company switching remain unverified because no valid non-member company ID was supplied.
- The live smoke returned HTTP 200 for `/gst/states`, login, `/auth/me`, `/branches`, and logout, then HTTP 401 for `/auth/me` using the old token. See [section-16-evidence.md](./section-16-evidence.md).
- The frontend does not implement token refresh or password-reset flows. Session expiry uses the validated `expires_at` when present and retains the configured client-side fallback otherwise.

## Adapter strategy

- `RealAuthAdapter` validates login and profile payloads with Zod, calls `/auth/me` and `/auth/logout`, and does not fall back to demo profile data.
- Permission sources default to `unavailable` if the selected company has no permissions array or any grant is outside the validated frontend permission enum.

## Product guardrails

- Protected routes fail closed rather than silently assuming the user has access.
- Prototype screens stay accessible to authenticated users with sample data while the permissions service is unavailable.
- Session data is kept in `sessionStorage` to avoid persisting financial data on the desk PC; a future HttpOnly session cookie design should replace this pattern once the backend supports it.
- Backend logout is best-effort. The client always clears local token, company cache, and in-flight API requests. The current live smoke confirmed the old token receives HTTP 401 after logout.
- `ServerPermissionSource` consumes the selected company membership from the validated login/profile response; its authorization semantics still need a cross-company negative check.

## Receipts

- Posted receipts cannot be edited or deleted.
- Receipt PDF/email, refunds, write-offs, vendor payments, reminders, and Razorpay are not implemented.
- Payments-by-invoice is not exposed as a dedicated frontend data source.
- Receipts load active payment methods from `GET /payment-methods?is_active=true&per_page=100`, submit each returned `value`, and use the method's linked `deposit_account_id` as the suggested account when it is eligible.
- Deposit accounts come from the selected company's active, non-group asset accounts marked `is_payment_account=true`. Unclassified assets are not offered.
- Existing accounts and payment methods need the backend migration and configuration before these flags and suggested accounts are available in deployed environments.
