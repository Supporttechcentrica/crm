# Section 16 evidence report

Evidence updated after the latest unit/build/browser checks and live API smoke.
“LOCAL VERIFIED” means covered by repository tests/build checks, not by a
successful live authenticated browser flow.

## Acceptance criteria status

|  AC | Criterion summary                                                                                | Status         | Current evidence and limitation                                                                                                                                                                    |
| --: | ------------------------------------------------------------------------------------------------ | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 | Typecheck and production build.                                                                  | LOCAL VERIFIED | Typecheck, production environment guard, and build passed individually with `VITE_API_BASE_URL=/api/v1`; the full `verify` chain stops at formatting.                                              |
|   2 | Login, company switch, prototypes, and sign-out application flow.                                | PARTIAL        | Live API login, profile, company-scoped `/branches`, logout, and old-token rejection passed. Live browser company switching is not verified; the persisted UI check covers other session behavior. |
|   3 | HTTP status/error handling, malformed responses, timeout/abort, retries, and token requirements. | LOCAL VERIFIED | Unit tests cover API errors, malformed payloads, aborts, and token requirements.                                                                                                                   |
|   4 | Design-system sample page.                                                                       | LOCAL VERIFIED | The design route is lazy-loaded and covered by repository tests.                                                                                                                                   |
|   5 | Idle warning, expiry, absolute limit, and session cleanup.                                       | PARTIAL        | Unit tests cover idle/absolute expiry, `expires_at`, and cleanup; live login returned `expires_at`. Waiting for a real expiry was not part of this smoke.                                          |
|   6 | Company-scoped stale-response protection.                                                        | LOCAL VERIFIED | Company-cache and stale-response behavior is covered by unit tests. The live `/branches` request confirms a positive scoped call, not stale-response behavior.                                     |
|   7 | MFA challenge, enrollment, recovery, lockout, expiry, and step-up.                               | DEFERRED       | Owner decision. No MFA UI, route, adapter method, configuration, or challenge behavior is implemented. See [ADR 0007](./adr/0007-mfa-deferred.md).                                                 |
|   8 | Permission checks and forbidden-route behavior.                                                  | PARTIAL        | Live membership `role`/`permissions` shapes were observed and the production source now validates company-scoped grants. Positive `/branches` returned 200; cross-company denial is not run.       |
|   9 | Invoice, receipt, executive prototypes, and review checklist.                                    | PARTIAL        | Prototype behavior is fixture-tested; ledger integration and Finance sign-off are not verified.                                                                                                    |
|  10 | Playwright E2E and axe scans across login and application routes.                                | LOCAL VERIFIED | Repository Playwright/a11y checks use mocked API responses. The opt-in real-backend UI check was run separately; the company-scoped API smoke is recorded below.                                   |
|  11 | CSP and deployment guidance.                                                                     | PARTIAL        | Nginx/security-header guidance exists; deployment on a real host has not been validated.                                                                                                           |
|  12 | Backend gaps, API contract notes, and open values documented.                                    | LOCAL VERIFIED | Current limitations, MFA deferral, observed session fields, and membership field shapes are documented.                                                                                            |
|  13 | Prevent mock auth adapter selection in production.                                               | LOCAL VERIFIED | `createAuthAdapter()` returns `RealAuthAdapter`; tests cover default and production-mode selection. No mock auth adapter remains.                                                                  |
|  14 | `verify` chains the project quality gates.                                                       | LOCAL VERIFIED | The npm script chains typecheck, lint, formatting, unit tests, build, bundle check, production audit, E2E, and a11y.                                                                               |
|  15 | Latest complete verification run passes.                                                         | PARTIAL        | All gates passed individually except `format:check`, which flags the backend-authored `FRONTEND_API_GUIDE.md`. The guide was committed unchanged as requested.                                     |
|  16 | Maintain this evidence report.                                                                   | LOCAL VERIFIED | This report records current-run evidence and distinguishes local tests from live backend checks.                                                                                                   |

## Current live backend output

The ignored `.env.local` was confirmed ignored and configured with
`VITE_API_BASE_URL=/api/v1` and the approved development proxy target. The
live API script uses only that configured target. Credentials were supplied
through terminal environment variables and are not recorded here.

```text
PASS POST /api/v1/auth/login (HTTP 200)
SCHEMA PASS auth.login
FIELDS auth.login role=true permissions=true expires_at=true last_login_at=true mfa_fields=false
FIELD SHAPES auth.login companies[].role=string companies[].permissions=array<string> expires_at=string last_login_at=string
PASS GET /api/v1/auth/me (HTTP 200)
SCHEMA PASS auth.me
FIELDS auth.me role=true permissions=true expires_at=false last_login_at=true mfa_fields=true
FIELD SHAPES auth.me companies[].role=string companies[].permissions=array<string> user.last_login_at=string user.mfa_enabled=boolean
PASS GET /api/v1/gst/states (HTTP 200)
SCHEMA PASS gst.states
PASS GET /api/v1/branches (HTTP 200)
SCHEMA PASS branches
PASS POST /api/v1/auth/logout (HTTP 200)
SCHEMA PASS auth.logout
PASS GET /api/v1/auth/me (HTTP 401)
SCHEMA PASS api.error
PASS logout revokes the access token (HTTP 401)
LIVE API smoke passed.
```

The smoke validates login, profile, states, branches, logout, and the old-token
401 response with the app's Zod schemas. It used the member company ID supplied
by the owner. No valid non-member company ID was supplied, so the negative
membership request and cross-company rejection remain NOT RUN.

## Unit tests and coverage

The latest unit run passed 150 tests across 13 files. Coverage thresholds in
`vite.config.ts` remain at 80% overall and 90% lines and branches for
`src/shared/api/**`, `src/features/auth/**`, `src/features/session/**`,
`src/shared/permissions.ts`, and `src/shared/lib/money.ts`.

```text
TOTAL                                      lines 98.12% (627/639) branches 96.28% (467/485)
src/App.tsx                                lines 93.96% (140/149) branches 91.38% (53/58)
src/vite-env.d.ts                          lines 100.00% (0/0) branches 100.00% (0/0)
src/config/env.ts                          lines 100.00% (19/19) branches 100.00% (21/21)
src/features/auth/authAdapter.ts           lines 100.00% (11/11) branches 100.00% (2/2)
src/features/company/companySwitcher.tsx   lines 100.00% (4/4) branches 100.00% (2/2)
src/features/design/DesignPage.tsx         lines 100.00% (5/5) branches 100.00% (0/0)
src/features/permissions/PermissionGate.tsx lines 100.00% (8/8) branches 100.00% (11/11)
src/features/prototypes/PrototypePages.tsx lines 100.00% (23/23) branches 100.00% (8/8)
src/features/prototypes/prototypeValidation.ts lines 100.00% (16/16) branches 100.00% (8/8)
src/features/session/sessionStore.ts       lines 100.00% (81/81) branches 100.00% (44/44)
src/features/shell/AppShell.tsx            lines 100.00% (47/47) branches 97.30% (72/74)
src/features/shell/DashboardPage.tsx       lines 100.00% (46/46) branches 100.00% (39/39)
src/features/shell/DashboardPreviewContext.ts lines 100.00% (1/1) branches 100.00% (0/0)
src/shared/permissions.ts                  lines 100.00% (18/18) branches 100.00% (11/11)
src/shared/api/companyCache.ts             lines 100.00% (19/19) branches 85.71% (6/7)
src/shared/api/httpClient.ts               lines 97.74% (130/133) branches 93.75% (135/144)
src/shared/lib/dateTime.ts                 lines 100.00% (7/7) branches 75.00% (3/4)
src/shared/lib/money.ts                    lines 100.00% (37/37) branches 100.00% (29/29)
src/shared/lib/returnTo.ts                 lines 100.00% (15/15) branches 100.00% (23/23)
```

Critical-module aggregates meet their 90% line and branch gates:

```text
src/shared/api/**             lines 98.06%, branches 93.37%
src/features/auth/**          lines 100.00%, branches 100.00%
src/features/session/**       lines 100.00%, branches 100.00%
src/shared/permissions.ts     lines 100.00% (18/18), branches 100.00% (11/11)
src/shared/lib/money.ts       lines 100.00%, branches 100.00%
```

The threshold gate was tested without weakening it: the global line threshold
was temporarily raised from 80% to 100%, `npm test` failed with
`Coverage for lines (96%) does not meet global threshold (100%)`, and the
threshold was restored to 80%. The normal 80%/90% coverage gate passes in the current unit run.

## Complete verification and dependency audit

`npm run verify` with `VITE_API_BASE_URL=/api/v1` stops at `format:check`
because Prettier flags `FRONTEND_API_GUIDE.md`. Per the request, that
backend-authored file was committed unchanged rather than reformatted. The
other gates were run independently and passed:

```text
Typecheck       passed
Lint            passed
Formatting      blocked by unchanged FRONTEND_API_GUIDE.md
Unit tests      13 files, 150 tests passed
Coverage        97.58% statements, 96.28% branches, 94.17% functions, 98.12% lines
Production build passed; Vite 8.3.8
Bundle check    124412 gzip bytes across 4 assets
Production audit 0 vulnerabilities
Playwright      9 passed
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
Additional cases cover session metadata, live last-login formatting, dashboard
states, shell interactions, hostile return paths, prototype validation, and
company-scoped permission parsing. The latest run reports 148 tests across 13
files.

## MFA source inventory

The source tree has no MFA screens, routes, adapter methods, session states,
environment flags, or MFA-specific tests. `AuthAdapter` remains, and its
factory returns only `RealAuthAdapter`; default and production-mode selection
are tested. The live smoke script reports MFA-related field names and JSON
types only; it does not implement an MFA flow. Documentation records the owner
deferral and future work in ADR 0007; none claims MFA is available or enforced.

## Session fields and MFA metadata

The live field-shape report observed:

- Login root `expires_at`: string.
- Login root `last_login_at`: string.
- `/auth/me` `user.last_login_at`: string.
- `/auth/me` `user.mfa_enabled`: boolean.

The frontend schemas also allow null or absent values for optional fields. The
app uses `expires_at` as the absolute session deadline when present and falls
back to its configured limit otherwise. The UI displays
`/auth/me.user.last_login_at` only when it is a non-empty string.

`user.mfa_enabled` is not evidence of MFA enforcement. MFA is deferred by
owner decision; see [ADR 0007](./adr/0007-mfa-deferred.md).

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
- `ServerPermissionSource` reads the selected company's validated membership
  and fails closed if permission data is missing or is not an array of
  strings. Unknown permission names are ignored and logged only in development;
  unit tests cover company isolation, unknown names, and malformed data.
- `README.md`, `CHANGELOG.md`, and `docs/adr/` exist. `.env.example` contains
  placeholders only; `.env.local` is ignored.

## Remaining work

- A known non-member company ID is still required to test the negative
  `/branches` authorization response. Do not invent an ID.
- Live browser company switching is not yet verified.
- MFA enforcement remains DEFERRED; the observed boolean `user.mfa_enabled`
  does not establish that MFA is working.
