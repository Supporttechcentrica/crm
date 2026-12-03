import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import { can, type Permission } from "../../shared/permissions";
import { useTheme } from "../../shared/theme";
import { AppTopbar, type TopbarCompany } from "./topbar";

export { DashboardPage } from "./DashboardPage";

type AppShellProps = {
  userName: string;
  userEmail?: string;
  lastLoginAt?: string | null;
  expiresAt?: string | null;
  onLogout: () => void;
  onChangePassword?: () => void;
  companySwitcher?: ReactNode;
  companies?: TopbarCompany[];
  activeCompanyId?: string;
  onCompanyChange?: (companyId: string) => void;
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
        label: "Record Payment",
        to: "/money/receipts",
        icon: "↔",
        permission: "payment.view",
      },
      ...(import.meta.env.DEV &&
      import.meta.env.VITE_ENABLE_ACCOUNTING_PREVIEW === "true"
        ? [
            {
              label: "Payments",
              to: "/accounting",
              icon: "₪",
              permission: "accounting.view" as Permission,
            },
          ]
        : []),
    ],
  },
  {
    label: "Payments",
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
        label: "Insights",
        to: "/prototypes/executive",
        icon: "▥",
        prototype: true,
      },
    ],
  },
  {
    label: "Masters",
    items: [
      {
        label: "Customers",
        to: "/masters/customers",
        icon: "◉",
        permission: "party.view",
      },
      {
        label: "Vendors",
        to: "/masters/vendors",
        icon: "◉",
        permission: "party.view",
      },
      {
        label: "Tax rates",
        to: "/masters/reference-data",
        icon: "⌘",
        anyOf: ["master.view", "master.manage"],
      },
      {
        label: "Import and export",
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
    description: "",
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
    title: "Customers",
    description: "Search and manage customer master records.",
    group: "Masters",
  },
  "/masters/customers": {
    title: "Customers",
    description: "Search and manage customer master records.",
    group: "Masters",
  },
  "/masters/customers/new": {
    title: "New customer",
    description: "Create a customer master record.",
    group: "Masters",
  },
  "/masters/vendors": {
    title: "Vendors",
    description: "Search and manage vendor master records.",
    group: "Masters",
  },
  "/masters/vendors/new": {
    title: "New vendor",
    description: "Create a vendor master record.",
    group: "Masters",
  },
  "/masters/parties/new": {
    title: "New party",
    description: "Create a customer, vendor, or customer and vendor record.",
    group: "Masters",
  },
  "/masters/reference-data": {
    title: "Tax rates",
    description: "Manage company tax rates used by invoices.",
    group: "Masters",
  },
  "/masters/data-exchange": {
    title: "Import and export",
    description: "Export and import company parties.",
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
  "/money/receipts": {
    title: "Record Payment",
    description: "Record and review customer receipts.",
    group: "Money",
  },
  "/money/receipts/new": {
    title: "Record Payment",
    description:
      "Record customer money and allocate it to outstanding invoices.",
    group: "Money",
  },
  "/accounting/journals": {
    title: "Journal vouchers",
    description: "Create, review, and post company journal entries.",
    group: "Payments",
  },
  "/prototypes/executive": {
    title: "Insights",
    description:
      "Company-level sales, collections, balances, and compliance status.",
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
  companies = [],
  activeCompanyId = "",
  onCompanyChange,
  permissions = [],
  children,
}: AppShellProps) {
  const location = useLocation();
  const { resolved: theme, setChoice } = useTheme();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(
    () => sessionStorage.getItem("finance-crm:sidebar-collapsed") === "true",
  );
  const navLinkRefs = useRef<Array<HTMLAnchorElement | null>>([]);

  useEffect(() => {
    sessionStorage.setItem("finance-crm:sidebar-collapsed", String(collapsed));
  }, [collapsed]);
  const page =
    pageDetails[location.pathname] ??
    (location.pathname.startsWith("/money/receipts/")
      ? {
          title: location.pathname.endsWith("/new")
            ? "Record Payment"
            : "Receipt",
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
            group: "Payments",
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
            : location.pathname.startsWith("/masters/parties/")
              ? {
                  title: "Party details",
                  description: "View customer or vendor master details.",
                  group: "Masters",
                }
              : {
                  title: "Page not found",
                  description:
                    "We could not find this page in the finance workspace.",
                  group: "Workspace",
                });
  const invoiceListPage = location.pathname === "/invoices";
  const invoiceBuilderPage =
    location.pathname === "/invoices/new" ||
    (location.pathname.startsWith("/invoices/") &&
      location.pathname.endsWith("/edit"));
  const pageHeaderClassName =
    page.title === "Dashboard" ? "page-header sr-only" : "page-header";

  useEffect(() => {
    document.title = `${page.title} | Centrica One`;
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
          {!collapsed ? (
            <img
              className="brand-logo"
              src="/centrica-one-logo.png"
              alt="Centrica One — Smart Billing. Smarter Finance."
            />
          ) : (
            <div className="brand-mark" aria-hidden="true">
              <img src="/centrica-sidebar-symbol.png" alt="" />
            </div>
          )}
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
            <strong>Centrica One</strong>
            <span className="version-label">
              Smart Billing. Smarter Finance.
            </span>
          </footer>
        ) : null}
      </aside>

      <main className="main-content" id="main-content">
        <AppTopbar
          trail={[
            {
              label: page.group,
              to: page.group === "Overview" ? "/dashboard" : undefined,
            },
            { label: page.title },
          ]}
          companies={companies}
          activeCompanyId={activeCompanyId}
          onCompanyChange={onCompanyChange ?? (() => undefined)}
          theme={theme}
          onToggleTheme={() => setChoice(theme === "dark" ? "light" : "dark")}
          userName={userName}
          onUserMenu={() => setAccountMenuOpen((value) => !value)}
          userMenuOpen={accountMenuOpen}
        />
        {accountMenuOpen ? (
          <div className="topbar-account-popover" role="menu">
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
              Centrica One · Smart Billing. Smarter Finance.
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
            <button type="button" className="ghost-button" onClick={onLogout}>
              Sign out
            </button>
          </div>
        ) : null}

        {!import.meta.env.PROD &&
        import.meta.env.VITE_USE_MOCK_API === "true" ? (
          <div className="prototype-banner" role="status">
            <div className="prototype-banner-copy">
              <span aria-hidden="true">ⓘ</span>
              <span>Mock data. Nothing is saved.</span>
            </div>
          </div>
        ) : null}

        {!invoiceBuilderPage ? (
          <header className={pageHeaderClassName}>
            <div>
              <h1 tabIndex={-1}>{page.title}</h1>
              {page.description ? <p>{page.description}</p> : null}
            </div>
            {invoiceListPage ? (
              <div className="page-header-actions">
                <NavLink className="primary-button" to="/invoices/new">
                  New invoice
                </NavLink>
              </div>
            ) : null}
          </header>
        ) : null}

        {children ?? <Outlet />}
      </main>
    </div>
  );
}
