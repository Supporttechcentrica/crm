# ADR 0004: Authentication adapters

- Status: Accepted
- Date: 2026-11-16

## Context

The frontend needs password login, profile lookup, and logout against the real
API. MFA is deferred separately by owner decision; no MFA flow is part of this
adapter.

## Decision

Use `RealAuthAdapter` for login, profile lookup, and logout, with Zod validation
for server responses. Keep the adapter limited to the supported password
login/profile/logout flow. Do not select or introduce a mock authentication
adapter in production.

## Consequences

`/auth/me` 401 ends the local session. Logout is attempted against the backend,
but local token, company cache, and active requests are always cleared. MFA
remains deferred until the owner schedules the complete security flow.
