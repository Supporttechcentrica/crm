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

## Latest verification

On 2026-11-19, `npm run verify` passed after the shell/dashboard changes:

- 119 unit tests passed across 12 files.
- Coverage: 96.11% statements, 93.23% branches, 94.08% functions, and 96.62%
  lines. The configured critical-module line and branch thresholds remained
  enabled and passed.
- 9 Playwright E2E tests passed.
- The axe suite passed on login and all configured application routes in both
  light and dark themes.
- Production dependency audit reported 0 vulnerabilities.
- Gzipped JS/CSS bundle: 124,030 bytes, below the 250 KiB budget.
- Contrast build gate passed all 20 declared text/background pairs; the
  minimum measured ratio was 5.98:1.

Playwright screenshots of login and dashboard were captured at 1920x1080,
1440x900, 1280x720, and 1024x768 in both themes under `docs/screenshots/`.
The dashboard had no document-level horizontal overflow at those viewport
widths.

Dashboard state review captures (1440x900) are also checked in:

- `dashboard-light-loading.png`, `dashboard-dark-loading.png`
- `dashboard-light-empty.png`, `dashboard-dark-empty.png`
- `dashboard-light-error.png`, `dashboard-dark-error.png`

## axe-core / Playwright

The `npm run a11y` suite runs one Playwright test that scans login and each
application route (`/dashboard`, invoices, receipts, executive view, design
sample, audit, and members). The test asserts zero axe-core violations on each
scanned page in light and dark themes.
