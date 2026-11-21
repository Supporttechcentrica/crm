# Changelog

## Unreleased

- Added persistent Light, Dark, and System themes with a keyboard-accessible
  top-bar and login-page control, no-flash head initialization, token parity,
  contrast, and reduced-motion support.

- Added Zod-validated `/auth/me`, unauthorized session expiry, and best-effort
  backend logout with unconditional local cleanup.
- Enabled same-origin production API paths and added Nginx deployment guidance.
- Wired sanitized return paths through login and session end.
- Added lazy prototype/design routes, finance-focused invoice and receipt
  validation, dashboard status states, and a finance sign-off walkthrough.
- Added a credential-gated live backend smoke command and documented current
  backend-dependent limits.
- Deferred MFA by owner decision and removed its mock screens, adapter methods,
  session states, configuration, and MFA-specific tests; see ADR 0007.
- Honor a validated server `expires_at` as the absolute client session deadline
  and display `last_login_at` when returned by `/auth/me`.
- Added self-hosted Inter variable font, light/dark design tokens, a WCAG AA
  contrast build gate, a compact navigation shell, formatted last-login
  metadata, and sample-only dashboard and prototype presentation.
- Added the design-system guide and finance review questions for the implemented
  foundation, shell, and dashboard slices.
- Added a sample-only invoice list and builder with decimal-safe GST summaries,
  validation, accessible issue confirmation, and responsive list controls.
  Tax and rupee rounding remain subject to Finance/CA sign-off.
- Added a sample-only receipt allocation prototype with deterministic
  oldest-first allocation, advances, per-invoice balance validation,
  keyboard-accessible confirmation, and local-only receipt fixtures.
- Added a sample-only executive finance overview, a reviewable system-state
  gallery, accessible exact-value KPI links, route focus/title checks, and
  light/dark responsive screenshot and axe coverage.

# Unreleased

- Added the v1.2 authentication contract fields and forced-password-change flow.
- Added mocked session keep-alive and server-aligned idle warning timing.
- Added the opt-in local OpenAPI contract checker.
