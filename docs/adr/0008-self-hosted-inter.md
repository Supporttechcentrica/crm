# ADR 0008: Self-hosted Inter variable font

- Status: Accepted
- Date: 2026-11-19
- Owner: Project owner

## Decision

Bundle `@fontsource-variable/inter` and serve its WOFF2 assets from the
application itself. This provides a consistent finance UI typeface without
runtime requests to a public font service.

## Dependency justification

`@fontsource-variable/inter` is the only new runtime dependency in this design
slice; it supplies the required self-hosted variable font and avoids a CDN.
