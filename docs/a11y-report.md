# Accessibility and Lighthouse report

## Lighthouse

Measured 2026-11-19 with Lighthouse 12.8.2 against the production build,
served locally in Chromium 1254 using Lighthouse's default mobile settings.
The dashboard run used a locally injected session token and isolated
`/auth/me` fixture; neither page contacted the live backend. Performance varied
between local runs, so these scores describe this run rather than a deployment
guarantee.

| Page                               | Performance | Accessibility | Best practices | SEO |
| ---------------------------------- | ----------: | ------------: | -------------: | --: |
| Login (`/`)                        |          85 |           100 |            100 |  82 |
| Authenticated shell (`/dashboard`) |          82 |           100 |            100 |  82 |

These are local baseline scores, not deployment guarantees. Repeat against the
production-like hosting stack after API routing, response headers, and final
assets are configured.

## Latest verification

On 2026-11-19, `npm run verify` passed after the shell/dashboard changes:

- 119 unit tests passed across 12 files.
- Coverage: 96.11% statements, 93.23% branches, 94.08% functions, and 96.62%
  lines. The configured critical-module line and branch thresholds remained
  enabled and passed: shared API 98.02% lines / 93.38% branches; auth, session,
  permissions, and money each 100% lines / 100% branches.
- 9 Playwright E2E tests passed.
- The axe suite passed on login and all configured application routes in both
  light and dark themes.
- Production dependency audit reported 0 vulnerabilities.
- Gzipped JS/CSS bundle: 124,068 bytes, below the 250 KiB budget.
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

A separate axe run at 375px on the authenticated dashboard also reported zero
violations, including keyboard-accessible table scrollers and named menu/nav
controls.

## axe-core / Playwright

The `npm run a11y` suite runs one Playwright test that scans login and each
application route (`/dashboard`, invoices, receipts, executive view, design
sample, audit, and members). The test asserts zero axe-core violations on each
scanned page in light and dark themes.
