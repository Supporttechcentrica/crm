# Insights Page Redesign Brief

## Purpose

Redesign **Insights** as an executive analysis and decision-support workspace, not a second dashboard. The dashboard should answer **“What needs attention right now?”** Insights should answer **“What changed, why did it change, where is the risk, and what decision should I make?”**

This brief records the current Dashboard and Insights content, their overlap, the metrics available in the existing summary contract, the backend gaps, a proposed page layout, and implementation guardrails. It is intended to be a complete handoff for a future UI redesign.

## Findings at a glance

- The Dashboard is at `/dashboard`. It is the quick operating view: current revenue/collections, invoice status, recent work, shortcuts, receivables aging, and attention items.
- The sidebar's **Insights** entry goes to `/insights`. The former `/prototypes/executive` URL redirects to the current page.
- Both views consume the company-scoped dashboard summary. Insights uses that shared source for comparisons, movement, composition, and risk analysis rather than duplicating the Dashboard's operating widgets.
- Insights now uses a comparison-first analysis layout with a deterministic readout, period trends, working-capital quality, customer balances, and controls. Unsupported compliance and reconciliation feeds remain visibly unavailable.
- The summary contract already has period comparisons, tax totals, receivables/payables, aging, trends, customer balances, cash position, and approvals. Use these to add analysis and context rather than copying the same number cards.
- Cash flow, authoritative generalized attention items, reconciliation exceptions, and compliance obligations are explicitly unsupported. Do not present them as real data or infer them in the browser.

## Current Dashboard: what it shows

Source: [DashboardPage.tsx](./src/features/shell/DashboardPage.tsx), [DashboardSummaryView.tsx](./src/features/shell/DashboardSummaryView.tsx), and the Dashboard styles under `src/features/shell/`.

### Header and scope

- Greeting/welcome banner, selected company, and current summary context.
- Financial-year selection filters the Dashboard summary.
- Summary values are company/permission scoped; unavailable values should remain visibly unavailable, not be shown as zero.

### Revenue and invoice overview

- **Total Revenue**: billed sales for the selected summary period.
- **Collections**: amount collected, plus a simple collected-vs-billed percentage when both values permit it.
- **Invoice Overview**: total invoiced amount and a billed-sales bar trend.
- **Invoice status counts**: paid, pending, overdue, and cancelled, with each status's share of the total.

### Operating widgets

- **Top Customers**: customers with outstanding balances.
- **Recent Activity**: recent activity events from the recent-activity data source.
- **Quick Actions**: shortcuts selected according to the user's permissions.
- **Recent Invoices**: recent invoice records and statuses.
- **Receivables ageing**: open receivables across current, 1–30, 31–60, 61–90, and 90+ day buckets; invoices without a due date are called out separately.
- **Needs attention**: overdue invoices, draft invoices, and cancelled invoices, with counts and invoice links.

The Dashboard's attention list is a focused UI assembled from overdue/draft/status information. It is **not** evidence that the generalized `attention_items` backend feed exists.

## Current Insights page: what it shows

Source: [InsightsPage.tsx](./src/features/insights/InsightsPage.tsx), its components under `src/features/insights/`, and the route wrapper in [ExecutivePage.tsx](./src/features/prototypes/ExecutivePage.tsx).

- A context/filter bar for company, currency, reporting period, equal-length previous-period comparison, balance as-of date, and generated timestamp. Supported ranges include month, quarter, financial year, and custom dates.
- A deterministic executive readout based on returned metric comparisons. It identifies unavailable comparison reasons and does not infer causes.
- **Performance**: billed-sales and collections trends, returned period comparisons, and tax-on-sales composition. Receipts are not matched to invoices billed in the same period.
- **Working capital quality**: receivables/payables aging, a derived overdue share, and a separate data-quality note for invoices without due dates.
- **Customer portfolio**: listed customer balances measured against total receivables; the page does not infer customer payment behavior.
- **Controls and obligations**: pending approvals, drafts, cash position, and an explicitly estimated GST liability. Unsupported compliance, reconciliation, cash-flow, and attention feeds remain unavailable.
- A deterministic findings feed whose thresholds are clearly marked as unapproved drafts.

The page uses the existing company-scoped summary endpoint, permission-gated metric availability, and permission-checked drill-through links. The Dashboard remains the operational view for current status and immediate actions.

## Overlap to remove or transform

| Existing information | Dashboard                               | Current Insights                       | Redesign direction                                                                                                                                                                                                      |
| -------------------- | --------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Billed sales/revenue | Prominent total and mini trend          | KPI card and chart series              | Keep the total on Dashboard. On Insights, emphasize period change, trend shape, comparison, and explainable drivers.                                                                                                    |
| Collections          | Total and collected-vs-billed indicator | KPI card and chart series              | Keep the operational amount on Dashboard. On Insights, analyze its period movement and relationship to sales; do not call the ratio a collection rate unless the backend supplies matched invoice/allocation semantics. |
| Receivables          | Aging and customer balances             | KPI card and customer panel            | Keep current balance/aging summary on Dashboard. On Insights, focus on aging mix, concentration, movement, and risk; label any derived measure and its data window.                                                     |
| Overdue receivables  | Needs-attention count and aging buckets | KPI card                               | Avoid another raw overdue tile. Show overdue share, aging deterioration/improvement, and drill-down records if the required source data is available.                                                                   |
| Customer balances    | Top Customers widget                    | Top 5 by outstanding                   | Replace duplicate list treatment with concentration analysis and payment/aging behavior. Full customer totals and history are prerequisites for reliable concentration or behavior claims.                              |
| Reporting period     | Financial-year picker                   | Month/quarter/financial-year selector  | Use a consistent global analysis filter bar on Insights, with an explicit comparison period and visible as-of date.                                                                                                     |
| GST                  | Not a primary Dashboard headline        | Estimated GST KPI and compliance panel | Use tax composition and estimate context only. Keep “estimated” prominent; never imply filed, final, or net liability.                                                                                                  |

## The page's distinct job

Use the following product boundary:

- **Dashboard = monitor and act.** Current state, exceptions, recent records, and shortcuts.
- **Insights = compare and understand.** Trends, drivers, portfolio composition, risk movement, and evidence-backed implications.
- **Detail pages = resolve.** Invoice, customer, receipt, journal, or compliance record work.

Do not duplicate a Dashboard widget as an Insights panel unless Insights adds a clear analytical layer (comparison, composition, movement, context, or explanation) and links back to the relevant source records.

## Proposed enterprise-grade information architecture

### 1. Analysis header and filter bar

At the top, show:

- Title: **Insights** with a short, decision-oriented subtitle.
- Selected company and reporting currency.
- Date range and period granularity (monthly/quarterly where supported).
- Comparison selector (previous equal-length period, prior year, or custom only if supported by the API).
- Financial-year and legal-entity filters where available.
- As-of date and last-refreshed/generated timestamp.
- Clear filter/reset action.

The current summary endpoint accepts date filters, financial-year selection, include-all-financial-years, and legal-entity scope. Validate combinations and display the active scope; do not imply that a comparison mode is available unless its values are returned or computed from trustworthy source data.

### 2. Executive readout: the “so what?”

Use one concise, high-signal readout rather than another row of identical amount cards:

- A short summary of the strongest observed movement.
- Up to three **evidence-backed** drivers with the metric, comparison window, and amount/percentage.
- A visible source/as-of context and “view records” route where possible.
- A clear “insufficient data” treatment when a comparison, driver, or source feed is unavailable.

Generate this text deterministically from available data and transparent rules. Do not claim causality (“because of”) unless source records establish it. Avoid ungrounded AI narratives or forecasts.

### 3. Performance and movement

Make the primary analysis visual:

- Billed sales and collections over the selected period, with clearly labeled series and comparison context.
- Period-over-period changes and absolute deltas, using the API's comparison values/reasons where present.
- Tax on sales composition (CGST, SGST, IGST, cess) if the tax metric is available.
- Optional invoice volume or average invoice size only when the necessary, consistently scoped invoice counts and amounts are available.
- A driver bridge/waterfall only when the application can attribute each change to valid underlying records; otherwise prefer a trend chart and annotated callouts.

This builds on the current financial-flow chart but makes comparisons and interpretation the primary content. It must not suggest an expense trend: the current backend does not provide one.

### 4. Working capital and receivables quality

Prefer the _quality and movement_ of working capital over another receivables/payables total:

- Receivables and payables aging composition, with exact values and period/as-of labels.
- Overdue share of receivables, if calculated from the same authorized and date-scoped totals.
- Aging movement between periods only when historical snapshots or equivalent reliable period data exist.
- Customer concentration by outstanding balance only when the feed provides the full population or a denominator adequate to calculate concentration. The existing top-customer list alone may be truncated and is not sufficient proof of total-population concentration.
- A customer risk table with outstanding amount, aging bucket, invoice count, and drill-through, provided those fields and permissions are available.
- Receivables without due dates as a data-quality signal, clearly separated from delinquency risk.

Potential derived measures such as DSO, overdue rate, or aging migration require documented formula, date window, denominator, and source coverage. Do not display them as canonical finance metrics until Finance approves their definition and the data supports them.

### 5. Portfolio/customer analysis

Add customer-level analysis only where the data supports it:

- Outstanding concentration and largest balance changes.
- Customer receivables grouped by aging risk.
- Invoice/collection history by customer and period.
- Payment timeliness or collection behavior only with due dates, posted allocation/payment history, and a defined calculation.
- Drill-through to the relevant customer/invoices, respecting permissions.

Do not infer customer health or likelihood to pay from a single outstanding balance or top-five ranking.

### 6. Cash, approvals, and controls

- **Cash position** is a point-in-time balance in the current contract and can be shown as a balance with its as-of date, if useful.
- Do not label cash position as cash flow, cash runway, inflows/outflows, or a forecast.
- Pending approvals are available in the summary contract and could support a compact control/throughput insight, subject to approval permission and data availability.
- Reconciliation exceptions should remain absent/unavailable until an authoritative reconciliation feed exists.

### 7. Tax and compliance

- Tax on sales can be shown as a period composition from the tax metric when available.
- Estimated GST liability may be included in a clearly marked **estimate** context with its basis/date.
- Compliance obligations, due dates, owners, and filed/submitted statuses must remain unavailable until the authoritative backend feed exists.
- Never treat a prepared filing payload as proof that a return was filed.

### 8. Insight feed and actionability

An optional ranked insight list can translate verified changes into next steps:

- Finding: measured change, scope, and comparison window.
- Why it matters: factual implication, not speculation.
- Evidence: source metric/record count and as-of/generated time.
- Action: relevant authorized drill-through.
- Confidence/data-quality note when coverage is partial.

Start with deterministic rules (for example, a material increase in overdue receivables) and have Finance approve thresholds. Do not create the feed from the unsupported `attention_items` metric or fabricate events in the browser.

## Current data: what can be used now

The company-scoped summary contract exposes these metric families. Every value is permission-gated and may be explicitly unavailable; do not silently substitute zero.

| Metric family                                                  | Potential Insights use          | Important boundary                                                                                            |
| -------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Billed sales, total invoiced, tax on sales                     | Performance and tax composition | Billed sales and total invoiced are different measures; preserve the documented definitions.                  |
| Collections                                                    | Period movement                 | Not a cash-flow series and not necessarily matched to invoices billed in the same period.                     |
| Revenue and collections trends                                 | Time-series comparison          | Trend bucket size varies with range; use returned period boundaries and avoid assuming every row is a month.  |
| Metric comparisons                                             | Prior-period delta/context      | Respect unavailable reasons such as no data, zero baseline, or negative baseline; do not invent a percentage. |
| Receivables, overdue receivables, receivables without due date | Working-capital analysis        | Snapshot/as-of measures; no due date uses document date for aging per current contract.                       |
| Payables                                                       | Working-capital context         | Treat as a balance, not an expense trend.                                                                     |
| Receivables and payables aging                                 | Risk composition                | Uses current, 1–30, 31–60, 61–90, and over-90-day buckets.                                                    |
| Top customers                                                  | Customer balance context        | May be limited to a ranked subset; do not assume complete customer coverage.                                  |
| Customer advances and customer credits                         | Separate balance context        | Credits do not reduce invoice balances under the current model.                                               |
| Cash position                                                  | Point-in-time liquidity balance | Not inflows/outflows; internal transfers are not reliably classified.                                         |
| Estimated GST liability                                        | Estimate context                | Not a filing amount; does not net all statutory adjustments/eligibility.                                      |
| Draft invoices and pending approvals                           | Workflow/throughput context     | Apply relevant permissions and avoid interpreting counts without a period/as-of label.                        |

### Explicitly unsupported today

These are not safe to display as populated Insights data until the backend contracts and sources exist:

- `cash_flow`: no reliable internal-transfer classifier/source.
- `attention_items`: no authoritative generalized attention feed.
- `reconciliation_exceptions`: no bank-reconciliation exception source/route.
- `compliance_items`: obligation dates, owners, and authoritative statuses are not modeled.
- A dependable expense trend, cash-flow forecast, cash runway, budget/target variance, DSO, customer payment propensity, or causal revenue-driver attribution.

The Dashboard's separate recent-activity widget is not the same as the unsupported normalized `recent_activity` summary metric. Confirm the current recent-activity endpoint's authorization, event coverage, and contract before reusing it for analytical claims.

See [FRONTEND_API_GUIDE.md](./FRONTEND_API_GUIDE.md) and [BACKEND_GAPS_PHASE_3B.md](./BACKEND_GAPS_PHASE_3B.md) for the existing API semantics and known backend work.

## Suggested page wireframe

```text
Insights
[Company] [Date range] [Compare with] [Financial year/entity] [As of / refreshed]

Executive readout
  One evidence-backed headline
  2–3 key movements with source links

Performance movement
  Billed sales + collections trend with comparison
  Tax-on-sales composition / verified movement drivers

Working capital quality
  Receivables & payables aging composition
  Overdue movement and receivables without due dates

Customer portfolio
  Concentration / customer balance movement (only with complete-enough data)

Controls and obligations
  Pending approvals (authorized)
  Compliance/reconciliation only when their source feeds are live

Evidence-backed insights
  Finding → supporting metric/records → next action
```

Treat this as a content hierarchy, not a requirement to make every section a card. Use a varied, restrained enterprise layout: one prominent analysis area, supporting evidence panels, meaningful whitespace, consistent units, and purposeful status colors. Avoid a wall of same-size KPI cards or decorative “AI insight” content without evidence.

## UX, data, and trust requirements

- Make company, currency, date range, comparison range, and as-of date visible and consistent across sections.
- Distinguish **period flows** (sales, collections) from **as-of balances** (receivables, payables, cash position).
- Show exact amounts on hover/focus or in details when compact currency formatting is used.
- Keep unavailable, unauthorized, unsupported, no-data, and actual-zero states distinct.
- Do not calculate comparisons against an incompatible period or suppress API comparison reasons.
- Name calculated measures as “derived,” provide a definition, and document numerator, denominator, scope, and period.
- Respect company/entity scope and metric-level permissions for all charts, drill-through links, and exported data.
- Ensure every visualization has a clear title, units, timeframe, and accessible text equivalent.
- Provide loading, error, empty, partial-data, and retry states; a partially available page should still identify which analysis is missing and why.
- Keep keyboard navigation, focus visibility, responsive behavior, and color contrast in line with existing application accessibility patterns.

## Suggested delivery sequence

1. **Keep the dashboard operational.** Avoid moving its quick actions, recent records, or current-state alerts into Insights.
2. **Reframe the current Insights shell.** Add a consistent analysis filter/context bar and comparison-first performance section.
3. **Use supported data first.** Add period comparisons, tax composition, receivables/payables aging analysis, and authorized approvals with explicit definitions.
4. **Validate derived measures with Finance.** Decide whether to define DSO, overdue share, collection efficiency, and customer concentration; verify source completeness and date semantics before implementation.
5. **Add backend capabilities as separate work.** Prioritize authoritative cash flow, activity, reconciliation, and compliance sources only after their data models, permissions, and lifecycle semantics are agreed.
6. **Add evidence-backed insight rules.** Version/approve thresholds, cite input metrics, and link each finding to authorized detail screens.
7. **Verify no dashboard duplication.** Review the two pages side-by-side for identical values repeated without additional analytical context.

## Acceptance checklist for the redesign

- [ ] Insights explains movement and risk, not just current totals.
- [ ] Every repeated metric adds comparison, composition, trend, or a clear analytical purpose.
- [ ] Dashboard remains the fastest path to current status, recent records, and operational actions.
- [ ] Date range, comparison, company/entity, currency, as-of, and generated-time context are unambiguous.
- [ ] Flow metrics and point-in-time balances are not conflated.
- [ ] Unsupported feeds are not represented as live data or silently replaced by zero.
- [ ] Estimated GST is never described as final or filed liability.
- [ ] Derived KPIs have approved formulas and sufficient source coverage.
- [ ] Every insight has traceable evidence and a permission-safe drill-through.
- [ ] Loading, error, empty, partial, unavailable, and actual-zero states are distinguishable.
- [ ] The responsive and accessible layout is validated at desktop and mobile widths.

## Source files reviewed

- [DashboardPage.tsx](./src/features/shell/DashboardPage.tsx)
- [DashboardSummaryView.tsx](./src/features/shell/DashboardSummaryView.tsx)
- [dashboardSummaryDataSource.ts](./src/features/shell/dashboardSummaryDataSource.ts)
- [ExecutivePage.tsx](./src/features/prototypes/ExecutivePage.tsx)
- [InsightsPage.tsx](./src/features/insights/InsightsPage.tsx)
- Insights components and styles under `src/features/insights/`
- [AppShell.tsx](./src/features/shell/AppShell.tsx)
- [App.tsx](./src/App.tsx)
- [FRONTEND_API_GUIDE.md](./FRONTEND_API_GUIDE.md)
- [BACKEND_GAPS_PHASE_3B.md](./BACKEND_GAPS_PHASE_3B.md)
