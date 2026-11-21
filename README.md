# Finance CRM

Finance CRM is a React and TypeScript frontend foundation for internal GST,
invoice, receipt, and finance-review workflows. The prototype screens contain
sample data; they are not connected to production ledger data.

## Development

```powershell
npm install
$env:VITE_API_BASE_URL = "/api/v1"
npm run dev
```

The recommended production topology is same-origin: serve the frontend and
proxy `/api/v1/` to the backend. Production builds also accept an absolute
HTTPS API URL when a same-origin proxy is not available. See
[the Nginx deployment example](./deploy/nginx-headers.conf.example).

For a separate development API host, put its address in the ignored
`.env.local`. The Vite development server proxies browser requests under
`/api` to `API_PROXY_TARGET`; this proxy is not included in production builds.
For example, the owner-approved development backend can be configured as:

```text
VITE_API_BASE_URL=/api/v1
API_PROXY_TARGET=http://100.75.195.102:8000
```

Use an approved development/test backend only, then restart Vite after
changing `.env.local`. Production builds continue to accept only a relative
API path or an absolute HTTPS URL.

## Verification

`npm run verify` runs typecheck, lint, formatting, unit tests with coverage,
production build, bundle-size check, dependency audit, Playwright E2E, and axe
accessibility scans.

```powershell
$env:VITE_API_BASE_URL = "/api/v1"
npm run verify
```

## Live backend smoke test

The smoke check sends real requests and requires a running backend plus
dedicated test credentials. It validates login and `/auth/me` responses with
Zod, checks `/gst/states`, calls a company-scoped path with `X-Company-ID`, and
logs out, then checks that the old token receives HTTP 401 from `/auth/me`.
Set `SMOKE_COMPANY_PATH` to an endpoint supported by the backend, using
`{companyId}` where the company ID belongs in the path.

```powershell
$env:SMOKE_EMAIL = "test-user@example.test"
$env:SMOKE_PASSWORD = "<test-password>"
$env:SMOKE_COMPANY_ID = "<test-company-id>"
$env:SMOKE_COMPANY_PATH = "/branches"
npm run smoke:live
```

The smoke script resolves its API base from `SMOKE_API_BASE_URL` when set;
otherwise it appends `/api/v1` to `API_PROXY_TARGET` when
`VITE_API_BASE_URL` is relative, or uses an absolute `VITE_API_BASE_URL`.
When run from Node, it reads `.env.local` as well as the current terminal
environment. A non-local resolved API URL must match the configured
`API_PROXY_TARGET`; localhost is allowed for local proxy testing.
`.env.example` contains placeholders only.

Use only a non-production test account. The defaults and sample values in this
guide are not deployable credentials or service endpoints.

## OpenAPI contract check

`npm run contract:check` is offline-capable and opt-in. Supply a local OpenAPI
JSON document or a URL:

```powershell
$env:OPENAPI_FILE = "C:\\path\\to\\resources\\openapi.json"
npm run contract:check
```

```powershell
$env:OPENAPI_URL = "https://approved-test-host/api/v1/openapi.json"
npm run contract:check
```

With neither variable set, the command prints `skipped: no spec provided` and
exits successfully. The backend repository keeps the canonical local spec at
`resources/openapi.json`. This check never runs as part of `npm run verify`.

## Live browser session check

The opt-in Playwright check exercises the real backend through the local Vite
proxy. Start Vite with `.env.local` configured as above, then set the local app
URL and credentials in the terminal environment:

```powershell
npx vite --host 127.0.0.1 --port 5175 --strictPort
```

In another terminal:

```powershell
$env:SMOKE_APP_BASE_URL = "http://127.0.0.1:5175"
$env:SMOKE_EMAIL = "test-user@example.test"
$env:SMOKE_PASSWORD = "<test-password>"
npm run e2e:live
```

It checks real login and `/auth/me`, session-only token storage, persistence
across reload, logout, rejection of a garbage token, and whether a returned
`last_login_at` is displayed. The live browser check is intentionally excluded
from `npm run verify` and does not mock API requests.

## Project decisions and current scope

- [Architecture decision records](./docs/adr/)
- [Backend gaps and API contract notes](./docs/backend-gaps.md)
- [Open product and finance values](./docs/open-values.md)
- [Prototype finance walkthrough](./docs/prototype-review-checklist.md)
- [Accessibility and Lighthouse report](./docs/a11y-report.md)
- [Section 16 evidence and acceptance status](./docs/section-16-evidence.md)
