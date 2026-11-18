# Backend gaps and adapter notes

This document records the current feature gaps and the adapter strategy used by the frontend while the backend API evolves.

## Confirmed gaps

- MFA is deferred by owner decision; no MFA challenge, enrollment, recovery-code, or step-up flow is implemented. See [ADR 0007](./adr/0007-mfa-deferred.md).
- The expected login metadata is `expires_at` (optional nullable date-time string) and `last_login_at` (optional nullable string); `/auth/me` exposes optional nullable `user.last_login_at`. These shapes are validated by the frontend schemas. The current credential attempt returned HTTP 401, so these fields and JSON types were not freshly verified in this run.
- A prior sanitized field-presence check observed an `/auth/me` key containing `mfa`, but did not preserve the exact key or type. The current 401 prevented re-reading it. It is not evidence that MFA is enforced.
- Company membership role/permission shapes, company switching, `/branches` authorization, and cross-company rejection remain unverified. No company-scoped request was made in the current run.
- The current Vite-proxy request to `/gst/states` returned HTTP 200. Login returned HTTP 401, so `/auth/me`, logout, and post-logout token revocation were not run in this attempt; see [section-16-evidence.md](./section-16-evidence.md).
- The frontend does not implement token refresh or password-reset flows. Session expiry uses the validated `expires_at` when present and retains the configured client-side fallback otherwise.

## Adapter strategy

- `RealAuthAdapter` validates login and profile payloads with Zod, calls `/auth/me` and `/auth/logout`, and does not fall back to demo profile data.
- Permission sources default to `unavailable` if the server does not include membership permission data.

## Product guardrails

- Protected routes fail closed rather than silently assuming the user has access.
- Prototype screens stay accessible to authenticated users with sample data while the permissions service is unavailable.
- Session data is kept in `sessionStorage` to avoid persisting financial data on the desk PC; a future HttpOnly session cookie design should replace this pattern once the backend supports it.
- Backend logout is best-effort. The client always clears local token, company cache, and in-flight API requests. Server-side revocation was not rechecked in the current run.
- `ServerPermissionSource` remains fail-closed until a company-bearing account provides verifiable membership permission data.
