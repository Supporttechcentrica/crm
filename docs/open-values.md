# Open values

This frontend intentionally keeps a short list of values that are still unresolved by the backend contract and must be reviewed with product before hardening the production deployment.

- `VITE_API_BASE_URL` — defaults to `/api/v1`; production accepts that same-origin path (recommended) or an absolute HTTPS URL.
- `VITE_ENABLE_PROTOTYPES` — default `true` in dev/staging, and it should stay off in production unless explicitly approved.
- `DEFAULT_SESSION_TIMEOUT_MINUTES` — placeholder default `30` minutes.
- `DEFAULT_ABSOLUTE_SESSION_LIMIT_HOURS` — placeholder default `12` hours.
- Invoice and receipt rounding rule — [TBC: CA to confirm]. The invoice prototype uses decimal-string arithmetic, rounds line tax half-up to paise, and rounds the final invoice total half-up to the nearest rupee. Finance's Chartered Accountant must approve line and invoice-total rounding before production accounting workflows are enabled.
- `last_login_at` is optional and is rendered only when the server returns it.
- MFA is deferred by owner decision. [TBC: phase/date to reinstate MFA]

Run the full gate with the production API path:

```text
VITE_API_BASE_URL=/api/v1 npm run verify
```

On PowerShell, set `$env:VITE_API_BASE_URL='/api/v1'` before invoking `npm run verify`. An absolute HTTPS API origin remains supported when same-origin proxying is not available.
