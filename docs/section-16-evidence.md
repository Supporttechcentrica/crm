# Section 16 evidence report

Evidence refreshed 2026-11-18. “LOCAL VERIFIED” means covered by repository
tests/build checks, not by a successful live authenticated session. No company
scoped request was made.

## Acceptance criteria status

|  AC | Criterion summary                                                                                | Status         | Current evidence and limitation                                                                                                                                                           |
| --: | ------------------------------------------------------------------------------------------------ | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 | Typecheck and production build.                                                                  | LOCAL VERIFIED | `npm run verify` passed with `VITE_API_BASE_URL=/api/v1`; the production environment guard and build passed.                                                                              |
|   2 | Login, company switch, prototypes, and sign-out application flow.                                | PARTIAL        | Application flow is fixture-tested. Current live login returned HTTP 401, so no live authenticated browser flow or company switch was completed.                                          |
|   3 | HTTP status/error handling, malformed responses, timeout/abort, retries, and token requirements. | LOCAL VERIFIED | Unit tests cover API errors, malformed payloads, aborts, and token requirements.                                                                                                          |
|   4 | Design-system sample page.                                                                       | LOCAL VERIFIED | The design route is lazy-loaded and covered by repository tests.                                                                                                                          |
|   5 | Idle warning, expiry, absolute limit, and session cleanup.                                       | PARTIAL        | Unit tests cover idle/absolute expiry, `expires_at`, and cleanup. Live session expiry and post-logout token behavior were not checked because login returned HTTP 401.                    |
|   6 | Company-scoped stale-response protection.                                                        | LOCAL VERIFIED | Company-cache and stale-response behavior is covered by unit tests. No live company-scoped request was made.                                                                              |
|   7 | MFA challenge, enrollment, recovery, lockout, expiry, and step-up.                               | DEFERRED       | Owner decision. No MFA UI, route, adapter method, configuration, or challenge behavior is implemented. See [ADR 0007](./adr/0007-mfa-deferred.md).                                        |
|   8 | Permission checks and forbidden-route behavior.                                                  | PARTIAL        | Client gates and fail-closed permission behavior are tested locally. Live membership permission shapes and authorization remain blocked until a company-bearing test account is provided. |
|   9 | Invoice, receipt, executive prototypes, and review checklist.                                    | PARTIAL        | Prototype behavior is fixture-tested; ledger integration and Finance sign-off are not verified.                                                                                           |
|  10 | Playwright E2E and axe scans across login and application routes.                                | LOCAL VERIFIED | Repository Playwright/a11y checks use mocked API responses. The persistent real-backend script is opt-in and was not run with credentials after the live 401.                             |
|  11 | CSP and deployment guidance.                                                                     | PARTIAL        | Nginx/security-header guidance exists; deployment on a real host has not been validated.                                                                                                  |
|  12 | Backend gaps, API contract notes, and open values documented.                                    | LOCAL VERIFIED | Current limitations, MFA deferral, expiry/last-login schema shapes, and open values are documented.                                                                                       |
|  13 | Prevent mock auth adapter selection in production.                                               | LOCAL VERIFIED | `createAuthAdapter()` returns `RealAuthAdapter`; tests cover default and production-mode selection. No mock auth adapter remains.                                                         |
|  14 | `verify` chains the project quality gates.                                                       | LOCAL VERIFIED | The npm script chains typecheck, lint, formatting, unit tests, build, bundle check, production audit, E2E, and a11y.                                                                      |
|  15 | Latest complete verification run passes.                                                         | LOCAL VERIFIED | The complete working-tree `npm run verify` passed. A clean clone is required separately and is reported in the final run output.                                                          |
|  16 | Maintain this evidence report.                                                                   | LOCAL VERIFIED | This report records current-run evidence and distinguishes local tests from live backend checks.                                                                                          |

## Current live backend output

The configured backend host was read from the ignored `.env.local`. The
development browser request used the local Vite proxy; no credentials were
sent to another host.

```text
GET http://127.0.0.1:5175/api/v1/gst/states
HTTP 200
{"data":[{"code":"01","name":"Jammu and Kashmir"},{"code":"02","name":"Himachal Pradesh"},{"code":"03","name":"Punjab"},{"code":"04","name":"Chandigarh"},{"code":"05","name":"Uttarakhand"},{"code":"06","name":"Haryana"},{"code":"07","name":"Delhi"},{"code":"08","name":"Rajasthan"},{"code":"09","name":"Uttar Pradesh"},{"code":"10","name":"Bihar"},{"code":"11","name":"Sikkim"},{"code":"12","name":"Arunachal Pradesh"},{"code":"13","name":"Nagaland"},{"code":"14","name":"Manipur"},{"code":"15","name":"Mizoram"},{"code":"16","name":"Tripura"},{"code":"17","name":"Meghalaya"},{"code":"18","name":"Assam"},{"code":"19","name":"West Bengal"},{"code":"20","name":"Jharkhand"},{"code":"21","name":"Odisha"},{"code":"22","name":"Chhattisgarh"},{"code":"23","name":"Madhya Pradesh"},{"code":"24","name":"Gujarat"},{"code":"25","name":"Daman and Diu"},{"code":"26","name":"Dadra and Nagar Haveli and Daman and Diu"},{"code":"27","name":"Maharashtra"},{"code":"28","name":"Andhra Pradesh"},{"code":"29","name":"Karnataka"},{"code":"30","name":"Goa"},{"code":"31","name":"Lakshadweep"},{"code":"32","name":"Kerala"},{"code":"33","name":"Tamil Nadu"},{"code":"34","name":"Puducherry"},{"code":"35","name":"Andaman and Nicobar Islands"},{"code":"36","name":"Telangana"},{"code":"37","name":"Andhra Pradesh"},{"code":"38","name":"Ladakh"},{"code":"97","name":"Other Territory"}]}
POST /api/v1/auth/login
HTTP 401
The provided credentials are incorrect.
```

The login attempt was not retried because it did not return HTTP 429. No
`/auth/me`, logout, old-token, company-scoped, or real-backend browser check
followed. The current credential attempt does not provide a user ID, company
list, role, or permission evidence. The company-scoped smoke remains NOT RUN
until the owner supplies a company-bearing account and `SMOKE_COMPANY_ID`.

## Unit tests and coverage

The current unit run passed 113 tests across 11 files. Coverage thresholds in
`vite.config.ts` remain at 80% overall and 90% lines and branches for
`src/shared/api/**`, `src/features/auth/**`, `src/features/session/**`,
`src/shared/permissions.ts`, and `src/shared/lib/money.ts`.

```text
File                                   Statements           Branches             Functions            Lines
TOTAL                                  95.74% (518/541)     92.14% (340/369)     93.66% (133/142)     96.00% (505/526)
src/App.tsx                            91.55% (141/154)     75.00% (45/60)       84.44% (38/45)       91.89% (136/148)
src/vite-env.d.ts                     100% (0/0)            100% (0/0)            100% (0/0)            100% (0/0)
src/config/env.ts                     100% (19/19)          100% (21/21)          100% (4/4)            100% (19/19)
src/features/auth/authAdapter.ts      100% (11/11)          100% (2/2)            100% (5/5)            100% (11/11)
src/features/company/companySwitcher.tsx 100% (3/3)         100% (0/0)            100% (3/3)            100% (3/3)
src/features/design/DesignPage.tsx    100% (1/1)            100% (0/0)            100% (1/1)            100% (1/1)
src/features/permissions/PermissionGate.tsx 100% (8/8)      100% (11/11)          100% (3/3)            100% (8/8)
src/features/prototypes/PrototypePages.tsx 100% (24/24)    100% (8/8)            100% (10/10)          100% (23/23)
src/features/prototypes/prototypeValidation.ts 76.47% (13/17) 62.50% (5/8)       100% (4/4)            75.00% (12/16)
src/features/session/sessionStore.ts  98.82% (84/85)       100% (44/44)          96.15% (25/26)       100% (81/81)
src/features/shell/AppShell.tsx       100% (11/11)          100% (13/13)          100% (4/4)            100% (11/11)
src/shared/permissions.ts             100% (4/4)            100% (2/2)            100% (3/3)            100% (4/4)
src/shared/api/companyCache.ts         100% (19/19)          85.71% (6/7)          100% (7/7)            100% (19/19)
src/shared/api/httpClient.ts           97.79% (133/136)     93.75% (135/144)      93.75% (15/16)       97.74% (130/133)
src/shared/lib/money.ts               100% (37/37)          100% (29/29)          100% (8/8)            100% (37/37)
src/shared/lib/returnTo.ts             83.33% (10/12)       95.00% (19/20)        100% (3/3)            83.33% (10/12)
```

The critical modules were also summarized directly from `coverage/lcov.info`:

```text
src/shared/api/**             lines 98.03% (149/152), branches 93.38% (141/151)
src/features/auth/**          lines 100.00% (11/11), branches 100.00% (2/2)
src/features/session/**       lines 100.00% (81/81), branches 100.00% (44/44)
src/shared/permissions.ts     lines 100.00% (4/4), branches 100.00% (2/2)
src/shared/lib/money.ts       lines 100.00% (37/37), branches 100.00% (29/29)
```

The threshold gate was tested without weakening it: the global line threshold
was temporarily raised from 80% to 100%, `npm test` failed with
`Coverage for lines (96%) does not meet global threshold (100%)`, and the
threshold was restored to 80%. The normal 80%/90% gate then passed.

## Complete verification and dependency audit

`npm run verify` with `VITE_API_BASE_URL=/api/v1` passed in the working tree:

```text
Typecheck       passed
Lint            passed
Formatting      passed
Unit tests      11 files, 113 tests passed
Coverage        95.74% statements, 92.14% branches, 93.66% functions, 96.00% lines
Production build passed; Vite 8.3.8
Bundle check    114959 gzip bytes across 4 assets
Production audit 0 vulnerabilities
Playwright      7 passed
A11y            1 passed
```

The full npm audit reports 14 developer-dependency vulnerabilities (6 moderate,
8 high); `npm audit --omit=dev` reports 0 production vulnerabilities. The
affected package names are `@typescript-eslint/eslint-plugin`,
`@typescript-eslint/parser`, `@typescript-eslint/type-utils`,
`@typescript-eslint/typescript-estree`, `@typescript-eslint/utils`,
`@vitejs/plugin-react`, `@vitest/coverage-v8`, `fdir`, `minimatch`,
`picomatch`, `tinyglobby`, `typescript-eslint`, `vite`, and `vitest`.
`npm audit fix` failed inside npm with `Cannot read properties of null
(reading 'edgesOut')`. `--force` was not used because npm's suggested fixes
require incompatible major downgrades. Compatible tool updates were applied:
`@vitejs/plugin-react` 6.3.0, Vite 8.3.8, Vitest 5.1.1, and
`@vitest/coverage-v8` 5.1.1. The TypeScript ESLint tool remains at 8.72.2
because the newer release was itself reported as high severity and the
suggested fix does not support this project's ESLint 10 / TypeScript 6 setup.

## Test-count history

The change from 117 to 105 was 12 removed declarations in the MFA-removal
change; no unrelated non-MFA behavior test was deleted or merged:

- `src/test/App.test.tsx`: recovery-code login; enrollment before challenge
  verification; successful MFA verification and route fallback.
- `src/test/appShell.test.tsx`: six-digit challenge submission; recovery-code
  submission.
- `src/test/authAdapter.test.ts`: real-adapter default selection; production
  mock-adapter blocking; non-production mock selection; MFA fail-closed
  behavior; wrong-code lockout; challenge expiry/one-time recovery codes;
  enrollment and step-up.

The first two adapter-selection behaviors have been restored as tests for the
real-only adapter factory, including production mode. The other ten cases
covered removed MFA or mock-MFA behavior and were not retained as dead tests.
Six additional cases now cover optional expiry, malformed session metadata,
server expiry and expired-token edges, and `last_login_at`; the current count
is therefore 113, not 105 or 117.

## MFA source inventory

The source tree has no MFA screens, routes, adapter methods, session states,
environment flags, or MFA-specific tests. `AuthAdapter` remains, and its
factory returns only `RealAuthAdapter`; default and production-mode selection
are tested. The live smoke script retains only a recursive response
field-presence check for keys containing `mfa`; it does not implement an MFA
flow. Documentation records the owner deferral and the future work in ADR
0007; none claims MFA is available or enforced.

## Session fields and MFA metadata

The current frontend schemas accept:

- Login root `expires_at`: optional, nullable ISO 8601 date-time string.
- Login root `last_login_at`: optional, nullable string.
- `/auth/me` `user.last_login_at`: optional, nullable string.

These are schema types, not freshly observed live JSON types: login returned
HTTP 401 in the current run. The app uses `expires_at` as the absolute session
deadline when present and falls back to its configured limit otherwise. The
UI displays `/auth/me.user.last_login_at` only when it is a non-empty string.

A previous sanitized presence-only check detected an `/auth/me` key containing
`mfa`; it did not record the exact key name or type. The current failed login
prevents confirming either. The property is not evidence of MFA enforcement.
MFA is deferred by owner decision; see [ADR 0007](./adr/0007-mfa-deferred.md).

## Code-path and file confirmation

- `resolveReturnTo` calls `sanitizeReturnTo` in
  [returnTo.ts](../src/shared/lib/returnTo.ts). Login and session-end handling
  call `resolveReturnTo` in [App.tsx](../src/App.tsx).
- Mocked Playwright cases in [app.spec.ts](../tests/app.spec.ts) cover signed-out
  `/invoices` return after login, hostile `returnTo` fallback to `/dashboard`,
  sessionStorage-only token storage, stale-token reload, and sign-out.
- `RealAuthAdapter.me()` calls `/auth/me` and validates with
  `authMeResponseSchema`. `logout()` posts `/auth/logout` and always clears
  local session state, company caches, and in-flight requests in `finally`.
  The real adapter does not provide fixture profile data. Login fields are now
  blank by default rather than forwarding demo credentials.
- `ServerPermissionSource` remains fail-closed until membership role and
  permission data are verified for a company-bearing account.
- `README.md`, `CHANGELOG.md`, and `docs/adr/` exist. `.env.example` contains
  placeholders only; `.env.local` is ignored.

## Remaining work

- A successful authenticated live run is blocked by HTTP 401. Do not retry
  unless the owner supplies working test credentials.
- Wait for a company-bearing user and `SMOKE_COMPANY_ID` before `/branches`,
  `X-Company-ID`, company switching, role, permission, or cross-company checks.
- Exact MFA response key/type and MFA enforcement remain unverified; MFA stays
  DEFERRED, and per-company permissions stay BLOCKED.
