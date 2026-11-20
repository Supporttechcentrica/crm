# Backend gaps and adapter notes

This document records the current feature gaps and the adapter strategy used by the frontend while the backend API evolves.

## Confirmed gaps

- The backend-authored [API guide](../FRONTEND_API_GUIDE.md) describes MFA challenge and enrollment behavior. This guide text has not been verified against the live backend; MFA remains deferred on the frontend by owner decision, and no MFA challenge, enrollment, recovery-code, or step-up flow is implemented. See [ADR 0007](./adr/0007-mfa-deferred.md).
- The live smoke observed login `expires_at: string`, login `last_login_at: string`, and `/auth/me` `user.last_login_at: string`. Null and absent values remain allowed by the frontend schemas.
- `/auth/me` returned `user.mfa_enabled: boolean`. This field is not evidence of MFA enforcement; MFA remains deferred by owner decision.
- Login and `/auth/me` company memberships include `role: string` and `permissions: array<string>`. `ServerPermissionSource` requires an array of strings, ignores unknown permission names (logged only in development), and retains known grants. The positive `/branches` request with the supplied member company ID returned HTTP 200. Cross-company rejection and live company switching remain unverified because no valid non-member company ID was supplied.
- The live smoke returned HTTP 200 for `/gst/states`, login, `/auth/me`, `/branches`, and logout, then HTTP 401 for `/auth/me` using the old token. See [section-16-evidence.md](./section-16-evidence.md).
- The frontend does not implement token refresh or password-reset flows. Session expiry uses the validated `expires_at` when present and retains the configured client-side fallback otherwise.

## Adapter strategy

- `RealAuthAdapter` validates login and profile payloads with Zod, calls `/auth/me` and `/auth/logout`, and does not fall back to demo profile data.
- Permission sources default to `unavailable` if the selected company has no permissions array or its shape is not an array of strings. Unknown permission strings are ignored and logged only in development; known grants remain available.

## Product guardrails

- Protected routes fail closed rather than silently assuming the user has access.
- Prototype screens stay accessible to authenticated users with sample data while the permissions service is unavailable.
- Session data is kept in `sessionStorage` to avoid persisting financial data on the desk PC; a future HttpOnly session cookie design should replace this pattern once the backend supports it.
- Backend logout is best-effort. The client always clears local token, company cache, and in-flight API requests. The current live smoke confirmed the old token receives HTTP 401 after logout.
- `ServerPermissionSource` consumes the selected company membership from the validated login/profile response; its authorization semantics still need a cross-company negative check.
