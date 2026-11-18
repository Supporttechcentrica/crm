# ADR 0001: Frontend tooling

- Status: Accepted
- Date: 2026-11-16

## Context

The finance frontend needs fast development feedback and a repeatable release
gate covering static checks, unit tests, end-to-end flows, and accessibility.

## Decision

Use TypeScript, React, Vite, Vitest with Testing Library, Playwright, axe-core,
ESLint, and Prettier. `npm run verify` is the release verification entry point.

## Consequences

The checks run locally without a backend, using controlled fixtures. The live
smoke test is separate because it requires a running backend and test account.
