import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import { DashboardStateControl } from "./DashboardPage";
import {
  DashboardPreviewContext,
  type DashboardState,
} from "./DashboardPreviewContext";
import { can, type Permission } from "../../shared/permissions";
import { ThemeControl } from "../../shared/ThemeControl";

export { DashboardPage } from "./DashboardPage";

type AppShellProps = {
  userName: string;
  userEmail?: string;
  lastLoginAt?: string | null;
  expiresAt?: string | null;
  onLogout: () => void;
  onChangePassword?: () => void;
  companySwitcher?: ReactNode;
  prototypeStateControl?: ReactNode;
  permissions?: Permission[];
  children?: ReactNode;
};

type NavItem = {
  label: string;
  to: string;
  icon: string;
  prototype?: boolean;
  permission?: Permission;
  anyOf?: Permission[];
};

const navGroups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", to: "/dashboard", icon: "▦" }],
  },
  {
    label: "Sales",
    items: [
      {
        label: "Invoices",
        to: "/invoices",
        icon: "▤",
        permission: "sales.view",
      },
    ],
  },
  {
    label: "Money",
    items: [
      {
        label: "Receipts",
        to: "/money/receipts",
        icon: "↔",
        permission: "payment.view",
      },
      ...(import.meta.env.DEV &&
      import.meta.env.VITE_ENABLE_ACCOUNTING_PREVIEW === "true"
        ? [
            {
              label: "Accounting",
              to: "/accounting",
              icon: "₪",
              permission: "accounting.view" as Permission,
            },
          ]
        : []),
    ],
  },
  {
    label: "Accounting",
    items: [
      {
        label: "Journal vouchers",
        to: "/accounting/journals",
        icon: "≡",
        permission: "accounting.view",
      },
    ],
  },
  {
    label: "Reports",
    items: [
      {
        label: "Executive view",
        to: "/prototypes/executive",
        icon: "▥",
        prototype: true,
      },
      {
        label: "System states",
        to: "/prototypes/system-states",
        icon: "◇",
        prototype: true,
      },
    ],
  },
  {
    label: "Masters",
    items: [
      {
        label: "Customers and vendors",
        to: "/masters/parties",
        icon: "◉",
        permission: "party.view",
      },
      {
        label: "Reference data",
        to: "/masters/reference-data",
        icon: "⌘",
        anyOf: ["master.view", "master.manage"],
      },
      {
        label: "Items",
        to: "/masters/items",
        icon: "▣",
        anyOf: ["product.view", "product.manage"],
      },
      {
        label: "Data exchange",
        to: "/masters/data-exchange",
        icon: "⇅",
        anyOf: ["data_exchange.view", "data_exchange.manage"],
      },
    ],
  },
  {
    label: "Admin",
    items: [
      {
        label: "Team",
        to: "/admin/team",
        icon: "♙",
        permission: "members.view",
      },
      {
        label: "Financial years",
        to: "/admin/financial-years",
        icon: "▣",
        anyOf: ["financial_year.view", "financial_year.manage"],
      },
      {
        label: "Company settings",
        to: "/admin/company-settings",
        anyOf: ["company.view", "company.manage"],
        icon: "⚙",
      },
    ],
  },
];

const pageDetails: Record<
  string,
  { title: string; description: string; group: string }
> = {
  "/dashboard": {
    title: "Dashboard",
    description:
      "Finance activity, receivables, cash position, and items needing attention.",
    group: "Overview",
  },
  "/invoices": {
    title: "Invoices",
    description:
      "Create tax invoices, quotations, and proforma invoices; manage converted sales documents.",
    group: "Sales",
  },
  "/invoices/new": {
    title: "New invoice",
    description:
      "Create a tax invoice, quotation, or proforma invoice. Other sales documents use conversion flows.",
    group: "Sales",
  },
  "/masters/parties": {
    title: "Customers and vendors",
    description: "Search and manage customer and vendor master records.",
    group: "Masters",
  },
  "/masters/parties/new": {
    title: "New party",
    description: "Create a customer, vendor, or customer and vendor record.",
    group: "Masters",
  },
  "/masters/reference-data": {
    title: "Reference data",
    description: "Manage units, HSN/SAC codes, and company tax rates.",
    group: "Masters",
  },
  "/masters/data-exchange": {
    title: "Data exchange",
    description: "Export and import company parties and items.",
    group: "Masters",
  },
  "/masters/items": {
    title: "Items",
    description: "Search and manage products and services.",
    group: "Masters",
  },
  "/admin/team": {
    title: "Team",
    description: "Manage access to this company.",
    group: "Admin",
  },
  "/admin/financial-years": {
    title: "Financial years",
    description: "Create and review the company's financial years.",
    group: "Admin",
  },
  "/admin/company-settings": {
    title: "Company settings",
    description: "Review and update company business details and logo.",
    group: "Admin",
  },
  "/masters/items/new": {
    title: "New item",
    description: "Create a product or service using configured reference data.",
    group: "Masters",
  },
  "/money/receipts": {
    title: "Receipts",
    description: "Record and review customer receipts.",
    group: "Money",
  },
  "/money/receipts/new": {
    title: "New receipt",
    description:
      "Record customer money and allocate it to outstanding invoices.",
    group: "Money",
  },
  "/accounting/journals": {
    title: "Journal vouchers",
    description: "Create, review, and post company journal entries.",
    group: "Accounting",
  },
  "/prototypes/executive": {
    title: "Executive view",
    description:
      "Company-level sales, collections, balances, and compliance status.",
    group: "Reports",
  },
  "/prototypes/system-states": {
    title: "System states",
    description:
      "Review sample sign-in, access, service, and session messages.",
    group: "Reports",
  },
  "/members": {
    title: "Company members",
    description: "Membership details for the selected company.",
    group: "Company",
  },
  "/audit": {
    title: "Audit trail",
    description: "A sample view of recent finance activity.",
    group: "Company",
  },
  "/_design": {
    title: "Design system",
    description: "Visual foundations and accessible interface patterns.",
    group: "Workspace",
  },
};

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((word) => word[0].toLocaleUpperCase())
      .join("") || "U"
  );
}

function SessionTimeRemaining({ expiresAt }: { expiresAt?: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!expiresAt) return null;
  const remainingMs = new Date(expiresAt).getTime() - now;
  if (
    !Number.isFinite(remainingMs) ||
    remainingMs <= 0 ||
    remainingMs > 15 * 60_000
  ) {
    return null;
  }
  const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  return (
    <small className="session-time">
      Session expires in about {minutes} min
    </small>
  );
}

export function AppShell({
  userName,
  userEmail,
  lastLoginAt,
  expiresAt,
  onLogout,
  onChangePassword,
  companySwitcher,
  prototypeStateControl,
  permissions = [],
  children,
}: AppShellProps) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [dashboardState, setDashboardState] = useState<DashboardState>("ready");
  const navLinkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const page =
    pageDetails[location.pathname] ??
    (location.pathname.startsWith("/money/receipts/")
      ? {
          title: location.pathname.endsWith("/new") ? "New receipt" : "Receipt",
          description: "Record or review a customer receipt.",
          group: "Money",
        }
      : location.pathname.startsWith("/accounting/journals/")
        ? {
            title: location.pathname.endsWith("/edit")
              ? "Edit journal voucher"
              : "Journal voucher",
            description:
              "Review or update a draft journal voucher for this company.",
            group: "Accounting",
          }
        : location.pathname.startsWith("/invoices/")
          ? {
              title: location.pathname.endsWith("/edit")
                ? "Edit invoice"
                : "Invoice",
              description:
                "Review or update a customer invoice or sales document.",
              group: "Sales",
            }
          : location.pathname.startsWith("/masters/parties/") &&
              location.pathname.endsWith("/edit")
            ? {
                title: "Edit party",
                description: "Update customer or vendor details.",
                group: "Masters",
              }
            : location.pathname.startsWith("/masters/items/")
              ? {
                  title: "Item",
                  description: "View and manage an item and its variants.",
                  group: "Masters",
                }
              : {
                  title: "Page not found",
                  description:
                    "We could not find this page in the finance workspace.",
                  group: "Workspace",
                });
  const liveSummaryPage =
    location.pathname === "/dashboard" ||
    location.pathname === "/prototypes/executive";
  const prototypePage = location.pathname === "/prototypes/system-states";
  const invoiceListPage = location.pathname === "/invoices";
  const statePreviewPage = location.pathname === "/prototypes/system-states";

  useEffect(() => {
    document.title = `${page.title} | Finance CRM`;
    const heading = document.querySelector<HTMLElement>("#main-content h1");
    heading?.focus({ preventScroll: true });
  }, [location.pathname, page.title]);

  const onNavKeyDown = (
    event: KeyboardEvent<HTMLAnchorElement>,
    index: number,
  ) => {
    let nextIndex: number | undefined;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % navLinkRefs.current.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + navLinkRefs.current.length) % navLinkRefs.current.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = navLinkRefs.current.length - 1;
    }

    if (nextIndex !== undefined) {
      event.preventDefault();
      navLinkRefs.current[nextIndex]?.focus();
    }
  };

  const formattedLastLogin = lastLoginAt
    ? formatFinanceDateTime(lastLoginAt)
    : null;
  let navIndex = 0;

  return (
    <div className={`app-shell${collapsed ? " is-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar">
        <div className="brand-wrap">
          <div className="brand-mark" aria-hidden="true">
            F
          </div>
          {!collapsed ? (
            <div className="brand-copy">
              <strong>Finance CRM</strong>
              <small>GST operations</small>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          className="ghost-button sidebar-toggle"
          aria-label={collapsed ? "Expand sidebar" : undefined}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
        >
          <span aria-hidden="true">{collapsed ? "→" : "←"}</span>
          {!collapsed ? <span>Collapse menu</span> : null}
        </button>

        <nav aria-label="Primary navigation" className="nav">
          {navGroups
            .map((group) => ({
              ...group,
              items: group.items.filter(
                (item) =>
                  (!item.permission || can(item.permission, permissions)) &&
                  (!item.anyOf ||
                    item.anyOf.some((permission) =>
                      can(permission, permissions),
                    )),
              ),
            }))
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <div className="nav-group" key={group.label}>
                {!collapsed ? (
                  <span className="nav-group-label">{group.label}</span>
                ) : null}
                {group.items.map((item) => {
                  const index = navIndex++;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      aria-label={collapsed ? item.label : undefined}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        isActive ? "nav-link active" : "nav-link"
                      }
                      ref={(element) => {
                        navLinkRefs.current[index] = element;
                      }}
                      onKeyDown={(event) => onNavKeyDown(event, index)}
                    >
                      <span className="nav-icon" aria-hidden="true">
                        {item.icon}
                      </span>
                      {!collapsed ? (
                        <span className="nav-link-label">{item.label}</span>
                      ) : null}
                      {!collapsed && item.prototype ? (
                        <span className="prototype-badge" aria-hidden="true">
                          Prototype
                        </span>
                      ) : null}
                    </NavLink>
                  );
                })}
              </div>
            ))}
        </nav>

        {!collapsed ? (
          <footer className="sidebar-footer">
            <strong>Finance CRM</strong>
            <span className="version-label">Internal finance platform</span>
          </footer>
        ) : null}
      </aside>

      <main className="main-content" id="main-content">
        <header className="topbar">
          <nav className="breadcrumbs" aria-label="Breadcrumbs">
            <span>{page.group}</span>
            <span aria-hidden="true">/</span>
            <strong aria-current="page">{page.title}</strong>
          </nav>
          <div className="topbar-actions">
            {companySwitcher}
            <ThemeControl />
            <details className="user-menu">
              <summary>
                <span className="avatar" aria-hidden="true">
                  {initials(userName)}
                </span>
                <span className="user-menu-name">{userName}</span>
              </summary>
              <div className="user-menu-popover">
                <strong>{userName}</strong>
                {userEmail ? <small>{userEmail}</small> : null}
                {formattedLastLogin ? (
                  <small className="last-login">
                    Last login:{" "}
                    <time dateTime={lastLoginAt ?? undefined}>
                      {formattedLastLogin}
                    </time>
                  </small>
                ) : null}
                <SessionTimeRemaining expiresAt={expiresAt} />
                <small className="about-label">
                  Finance CRM · Internal workspace
                </small>
                {onChangePassword ? (
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={onChangePassword}
                  >
                    Change password
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ghost-button"
                  onClick={onLogout}
                >
                  Sign out
                </button>
              </div>
            </details>
          </div>
        </header>

        {!import.meta.env.PROD &&
        import.meta.env.VITE_USE_MOCK_API === "true" ? (
          <div className="prototype-banner" role="status">
            <div className="prototype-banner-copy">
              <span aria-hidden="true">ⓘ</span>
              <span>Mock data. Nothing is saved.</span>
            </div>
          </div>
        ) : null}

        {prototypePage ? (
          <div className="prototype-banner" role="note">
            <div className="prototype-banner-copy">
              <span aria-hidden="true">ⓘ</span>
              <span>
                Prototype: sample data only. Nothing here is saved, posted or
                sent.
              </span>
            </div>
            {statePreviewPage
              ? (prototypeStateControl ?? (
                  <DashboardStateControl
                    state={dashboardState}
                    onChange={setDashboardState}
                    label="Preview system-state screen"
                  />
                ))
              : null}
          </div>
        ) : null}
        {liveSummaryPage ? (
          <div className="prototype-banner" role="status">
            <div className="prototype-banner-copy">
              <span aria-hidden="true">ⓘ</span>
              <span>
                Live company data. Unsupported feeds are identified in the
                widgets.
              </span>
            </div>
          </div>
        ) : null}

        <header className="page-header">
          <div>
            <h1 tabIndex={-1}>{page.title}</h1>
            <p>{page.description}</p>
          </div>
          {location.pathname === "/dashboard" ? (
            <div className="page-header-actions">
              <NavLink className="secondary-button" to="/invoices">
                View invoices
              </NavLink>
            </div>
          ) : invoiceListPage ? (
            <div className="page-header-actions">
              <NavLink className="primary-button" to="/invoices/new">
                New invoice
              </NavLink>
            </div>
          ) : null}
        </header>

        <DashboardPreviewContext.Provider
          value={{ state: dashboardState, setState: setDashboardState }}
        >
          {children ?? <Outlet />}
        </DashboardPreviewContext.Provider>
      </main>
    </div>
  );
}
