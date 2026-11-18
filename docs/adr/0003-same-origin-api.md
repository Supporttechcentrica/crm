# ADR 0003: Same-origin API routing

- Status: Accepted
- Date: 2026-11-16

## Context

The application needs a production API origin that avoids browser CORS
configuration and keeps the browser-facing request origin stable.

## Decision

Use `/api/v1` as the default and recommended production API base path. Nginx
proxies that path to the backend. An absolute HTTPS URL remains supported for
deployments that cannot provide the proxy.

## Consequences

Production build checks accept a root-relative API path or an absolute HTTPS
URL. The Nginx example includes report-only CSP and cache guidance; deployment
owners must replace the example backend address and validate headers in their
own environment.
