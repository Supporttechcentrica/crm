# Design system

The UI foundation is implemented in `src/index.css` and previewed at the
development-only `/_design` route. The current design work covers the shared
tokens, application shell, login presentation, and sample dashboard. Invoice,
receipt, and executive-page redesigns remain future slices.

## Visual foundations

- Typeface: self-hosted Inter Variable; system sans-serif fallbacks are used.
- Base size: 14px, with compact 12px/13px supporting text and 16px/20px/24px
  headings and emphasis.
- Neutral and accent scales, semantic status colors, surfaces, focus ring,
  radius, and content-width tokens are CSS custom properties in `:root`.
- Dark semantic values follow `prefers-color-scheme: dark`; both themes are
  exercised by the browser accessibility suite.
- Content is capped at 1440px with 24px page gutters, reduced at tablet widths.
- Controls and cards use 6px and 8px radii. Elevation is reserved for menus.
- Keyboard focus is visible; reduced-motion preferences are respected.
- Amounts use the shared decimal-safe money formatters. Compact KPI amounts
  expose their exact value through a tooltip and screen-reader-only text.
- Server timestamps are formatted in `Asia/Kolkata`; absent last-login data is
  not rendered.

## Semantic token roles

| Role          | Light theme           | Dark theme            |
| ------------- | --------------------- | --------------------- |
| Canvas        | Neutral 25 `#FAFBFC`  | `#121821`             |
| Surface       | Neutral 0 `#FFFFFF`   | `#1F2733`             |
| Muted surface | Neutral 50 `#F5F7FA`  | `#273140`             |
| Main text     | Neutral 800 `#1F2733` | `#F5F7FA`             |
| Muted text    | Neutral 600 `#4B5666` | Neutral 300 `#CBD3DE` |
| Border        | Neutral 200 `#E2E7EE` | Neutral 700 `#343D4B` |
| Accent        | Accent 600 `#3B4FD6`  | `#AAB7FF`             |

The full neutral, accent, semantic, and state values are maintained as CSS
variables and displayed in the `/_design` gallery. `npm run build` runs
`scripts/check-contrast.mjs`, which checks the defined text/background pairs
against the WCAG AA 4.5:1 threshold in light and dark themes and fails on a
regression.

## Components and interaction patterns

- **Application shell:** grouped navigation, collapsible icon rail, keyboard
  arrow navigation, skip link, breadcrumbs, responsive top bar, user menu,
  company selector, page-specific title and browser document title.
- **Prototype notice:** non-dismissible sample-data notice is shown on
  prototype pages and dashboard; it states that nothing is saved, posted, or
  sent.
- **Dashboard:** linked KPI cards, compact trend labels, exact amount
  disclosure, receivables ageing, cash-flow SVG with a table alternative,
  attention items, activity table, and loading/empty/error preview states.
- **Forms and actions:** semantic labels, visible focus, disabled/primary/
  secondary/ghost/destructive button treatments, and live login feedback.
- **Finance values:** keep money as decimal strings and use shared formatting
  helpers; never calculate monetary values with binary floating-point
  arithmetic.
- **Document lifecycle:** prototype document states are Draft, Issued, and
  Cancelled only.

## Accessibility and responsive verification

`npm run a11y` runs axe against the login and application routes in light and
dark themes. `npm run e2e` covers keyboard navigation, collapsed navigation,
session flows, prototype notices, and dashboard state previews. Tables scroll
within their containers at narrow widths; the overall page is intended to
remain usable down to 360px. These checks do not represent a completed
manual assistive-technology audit.

The current contrast gate checks its declared semantic text/background pairs;
it is not a substitute for checking every possible component state or
user-supplied content color.
