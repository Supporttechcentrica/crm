# ADR 0002: Browser token storage

- Status: Accepted temporarily
- Date: 2026-11-16

## Context

The current API issues a bearer access token and does not define an
HttpOnly-cookie session contract.

## Decision

Keep the access token in tab-scoped `sessionStorage`; clear it on sign-out,
session expiry, and unauthorized `/auth/me`. Do not persist financial response
data in browser storage.

## Consequences

This is a compatibility choice, not the preferred long-term session design.
JavaScript-accessible tokens are exposed to successful script injection. The
backend should provide an HttpOnly, Secure, SameSite cookie flow before this
storage approach is reconsidered for production.
