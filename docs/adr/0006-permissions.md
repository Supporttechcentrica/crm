# ADR 0006: Permission checks

- Status: Accepted
- Date: 2026-11-16

## Context

Finance routes and data are company-scoped, but the backend permission
contract does not yet provide effective membership grants consistently.

## Decision

Use explicit required, any-of, and all-of permission checks. Missing or
unavailable grants fail closed. Keep development mock grants separate from the
production permission source.

## Consequences

The UI can deny access safely when grants are unavailable, but this does not
replace backend authorization. Every protected API must independently enforce
company membership and permission policy.
