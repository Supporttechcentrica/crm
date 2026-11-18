# Accessibility and Lighthouse report

## Lighthouse

Measured 2026-11-16 with Lighthouse 12.8.2 against the production build,
served locally in Chromium 1254 using Lighthouse's default mobile settings.
The shell run used an isolated local `/auth/me` fixture; it is not a live
backend measurement.

| Page                               | Performance | Accessibility | Best practices | SEO |
| ---------------------------------- | ----------: | ------------: | -------------: | --: |
| Login (`/`)                        |          89 |           100 |            100 |  82 |
| Authenticated shell (`/dashboard`) |          88 |           100 |            100 |  82 |

These are local baseline scores, not deployment guarantees. Repeat against the
production-like hosting stack after API routing, response headers, and final
assets are configured.

## axe-core / Playwright

The `npm run a11y` suite passed on 2026-11-16: one Playwright test scans login
and each application route (`/dashboard`, invoices, receipts, executive view,
design sample, audit, and members). The test asserts zero axe-core violations
on each scanned page.
