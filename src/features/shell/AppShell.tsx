import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { formatFinanceDateTime } from "../../shared/lib/dateTime";
import { can, type Permission } from "../../shared/permissions";
import { useTheme } from "../../shared/theme";
import { ThemeControl } from "../../shared/ThemeControl";
import { AppTopbar, type TopbarCompany } from "./topbar";
import "./sidebar.css";

export { DashboardPage } from "./DashboardPage";

type AppShellProps = {
  userName: string;
  userId?: string;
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
    items: [{ label: "Dashboard", to: "/dashboard", icon: "dashboard" }],
  },
  {
    label: "Sales",
    items: [
      {
        label: "Invoices",
        to: "/invoices",
        icon: "invoice",
        permission: "sales.view",
      },
      {
        label: "Cancelled Invoices",
        to: "/invoices?view=cancelled",
        icon: "cancelledInvoice",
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
        icon: "receipt",
        permission: "payment.view",
      },
      ...(import.meta.env.DEV &&
      import.meta.env.VITE_ENABLE_ACCOUNTING_PREVIEW === "true"
        ? [
            {
              label: "Payments",
              to: "/accounting",
              icon: "payments",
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
        icon: "journal",
        permission: "accounting.view",
      },
    ],
  },
  {
    label: "Reports",
    items: [
      {
        label: "Insights",
        to: "/insights",
        icon: "insights",
      },
    ],
  },
  {
    label: "Masters",
    items: [
      {
        label: "Customers",
        to: "/masters/customers",
        icon: "customers",
        permission: "party.view",
      },
      {
        label: "Vendors",
        to: "/masters/vendors",
        icon: "vendors",
        permission: "party.view",
      },
      {
        label: "Tax rates",
        to: "/masters/reference-data",
        icon: "tax",
        anyOf: ["master.view", "master.manage"],
      },
      {
        label: "Import and export",
        to: "/masters/data-exchange",
        icon: "exchange",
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
        icon: "team",
        permission: "members.view",
      },
      {
        label: "Financial years",
        to: "/admin/financial-years",
        icon: "calendar",
        anyOf: ["financial_year.view", "financial_year.manage"],
      },
      {
        label: "Company settings",
        to: "/admin/company-settings",
        anyOf: ["company.view", "company.manage"],
        icon: "company",
      },
    ],
  },
];

function NavIcon({ name }: { name: string }) {
  const svgProps = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };

  const icons: Record<string, ReactNode> = {
    dashboard: (
      <svg {...svgProps}>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
    invoice: (
      <svg {...svgProps}>
        <path d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z" />
        <path d="M14 3.5v4h4M8 12h8M8 16h8" />
      </svg>
    ),
    cancelledInvoice: (
      <svg {...svgProps}>
        <path d="M6 3.5h8l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z" />
        <path d="M14 3.5v4h4m-9 5 5 5m0-5-5 5" />
      </svg>
    ),
    receipt: (
      <svg {...svgProps}>
        <path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z" />
        <path d="M9 8h6M9 11.5h6" />
        <path d="M12 14v3m-1.5-1.5H13" />
      </svg>
    ),
    payments: (
      <svg {...svgProps}>
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <path d="M3 9h18M7 14h4" />
        <circle cx="17" cy="14" r="1.5" />
      </svg>
    ),
    journal: (
      <svg {...svgProps}>
        <path d="M5 4.5h14v16H5a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2z" />
        <path d="M7 4.5v16M11 9h5m-5 4h5m-5 4h4" />
      </svg>
    ),
    signOut: (
      <svg {...svgProps}>
        <path d="M10 17l5-5-5-5m5 5H3" />
        <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
      </svg>
    ),
    insights: (
      <svg {...svgProps}>
        <path d="M4 20V10m6 10V4m6 16v-7m4 7H2" />
      </svg>
    ),
    customers: (
      <svg {...svgProps}>
        <path d="M16 20v-1.5A3.5 3.5 0 0 0 12.5 15h-5A3.5 3.5 0 0 0 4 18.5V20" />
        <circle cx="10" cy="8" r="3.5" />
        <path d="M17 11a3 3 0 0 0 0-6m3 15v-1.5A3.5 3.5 0 0 0 17.5 15H17" />
      </svg>
    ),
    vendors: (
      <svg {...svgProps}>
        <path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z" />
        <circle cx="7" cy="18" r="2" />
        <circle cx="18" cy="18" r="2" />
      </svg>
    ),
    tax: (
      <svg {...svgProps}>
        <path d="M6 18 18 6" />
        <circle cx="7" cy="7" r="2.5" />
        <circle cx="17" cy="17" r="2.5" />
      </svg>
    ),
    exchange: (
      <svg {...svgProps}>
        <path d="m7 7-4 4 4 4M3 11h14M17 17l4-4-4-4m4 4H7" />
      </svg>
    ),
    team: (
      <svg {...svgProps}>
        <path d="M12 3 19 6v5c0 4.5-2.8 8-7 10-4.2-2-7-5.5-7-10V6z" />
        <path d="M12 8v8m-4-4h8" />
      </svg>
    ),
    calendar: (
      <svg {...svgProps}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4m8-4v4M3 10h18" />
      </svg>
    ),
    company: (
      <svg {...svgProps}>
        <path d="M4 21V7l8-4 8 4v14M9 21v-6h6v6M7 10h2m6 0h2M7 13h2m6 0h2" />
      </svg>
    ),
  };

  return icons[name] ? (
    <span data-nav-icon={name}>{icons[name]}</span>
  ) : (
    <span data-nav-icon={name} aria-hidden="true">
      {name}
    </span>
  );
}

const pageDetails: Record<
  string,
  {
    title: string;
    description: string;
    group: string;
    showShellHeading?: boolean;
  }
> = {
  "/dashboard": {
    title: "Dashboard",
    description: "Your complete financial overview at a glance.",
    group: "Overview",
  },
  "/invoices": {
    title: "Invoices",
    description: "Create, manage and track your invoices effortlessly.",
    group: "Sales",
  },
  "/invoices/new": {
    title: "Create Invoice",
    description: "Generate professional invoices in just a few clicks.",
    group: "Sales",
  },
  "/masters/parties": {
    title: "Customers",
    description:
      "Manage customer relationships and billing information seamlessly.",
    group: "Masters",
  },
  "/masters/customers": {
    title: "Customers",
    description:
      "Manage customer relationships and billing information seamlessly.",
    group: "Masters",
  },
  "/masters/customers/new": {
    title: "New Customer",
    description: "Build stronger connections, one customer at a time.",
    group: "Masters",
  },
  "/masters/vendors": {
    title: "Vendors",
    description: "Simplify vendor management and financial transactions.",
    group: "Masters",
  },
  "/masters/vendors/new": {
    title: "New Vendor",
    description: "Create a vendor master record.",
    group: "Masters",
  },
  "/masters/parties/new": {
    title: "New Party",
    description: "Create a customer, vendor, or customer and vendor record.",
    group: "Masters",
  },
  "/masters/reference-data": {
    title: "Tax rates",
    description: "Simplify tax management and stay GST compliant.",
    group: "Masters",
  },
  "/masters/data-exchange": {
    title: "Import and export",
    description: "Export and import company parties.",
    group: "Masters",
  },
  "/admin/team": {
    title: "Team",
    description: "Manage team access, roles and responsibilities.",
    group: "Admin",
    showShellHeading: false,
  },
  "/admin/financial-years": {
    title: "Financial years",
    description: "Create and review the company's financial years.",
    group: "Admin",
    showShellHeading: false,
  },
  "/admin/company-settings": {
    title: "Company settings",
    description: "Review and update company business details and logo.",
    group: "Admin",
    showShellHeading: false,
  },
  "/money/receipts": {
    title: "Record Payment",
    description: "Stay updated with every incoming payment.",
    group: "Money",
  },
  "/money/receipts/new": {
    title: "Record Payment",
    description: "Add a payment and choose which invoices it covers.",
    group: "Money",
  },
  "/accounting": {
    title: "Payments",
    description: "Track every payment with accuracy and confidence.",
    group: "Money",
  },
  "/accounting/journals": {
    title: "Journal vouchers",
    description: "Record daily transactions with precision and ease.",
    group: "Payments",
  },
  "/insights": {
    title: "Insights",
    description: "Compare financial performance, working capital and risk.",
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

const MOBILE_QUERY = "(max-width: 860px)"; // keep in sync with sidebar.css

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window.matchMedia === "function"
      ? window.matchMedia(MOBILE_QUERY).matches
      : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia(MOBILE_QUERY);
    const update = () => setIsMobile(query.matches);
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", update);
      return () => query.removeEventListener("change", update);
    }
    query.addListener(update);
    return () => query.removeListener(update);
  }, []);
  return isMobile;
}

export function AppShell({
  userName,
  userId,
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
  const brandLogoSrc =
    theme === "dark" ? "/centrica-one-logo-dark.png" : "/centrica-one-logo.png";
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // The drawer is open only for the path it was opened on, so navigating
  // (or leaving the mobile layout) closes it without any extra effect.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const drawerOpen = isMobile && drawerPath === location.pathname;
  const iconOnly = collapsed && !isMobile;
  const closeDrawer = () => setDrawerPath(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const navLinkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const invoiceViewParams = new URLSearchParams(location.search);
  const isCancelledInvoicesPage =
    location.pathname === "/invoices" &&
    (invoiceViewParams.get("view") === "cancelled" ||
      invoiceViewParams.get("status") === "cancelled");
  const page =
    (isCancelledInvoicesPage
      ? {
          title: "Cancelled Invoices",
          description: "Review invoices that have been cancelled.",
          group: "Sales",
        }
      : pageDetails[location.pathname]) ??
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
                ? "Edit Invoice"
                : "Invoice",
              description:
                "Review or update a customer invoice or sales document.",
              group: "Sales",
            }
          : location.pathname === "/masters/parties/new"
            ? {
                title: "New Party",
                description: "Add customer or vendor details.",
                group: "Masters",
              }
            : location.pathname.startsWith("/masters/parties/") &&
                location.pathname.endsWith("/edit")
              ? {
                  title: "Edit Party",
                  description: "Update customer or vendor details.",
                  group: "Masters",
                }
              : location.pathname.startsWith("/masters/parties/")
                ? {
                    title: "Party Details",
                    description: "View customer or vendor master details.",
                    group: "Masters",
                  }
                : {
                    title: "Page not found",
                    description:
                      "We could not find this page in the finance workspace.",
                    group: "Workspace",
                  });
  const invoiceListPage =
    location.pathname === "/invoices" && !isCancelledInvoicesPage;
  const invoiceBuilderPage =
    location.pathname === "/invoices/new" ||
    (location.pathname.startsWith("/invoices/") &&
      location.pathname.endsWith("/edit"));
  const pageHeaderClassName =
    page.title === "Dashboard" ? "page-header sr-only" : "page-header";

  useEffect(() => {
    document.title = `${page.title} | Centrica One`;
    const mainContent = document.querySelector<HTMLElement>("#main-content");
    if (!mainContent) return;

    let focusedHeading = mainContent.querySelector<HTMLElement>("h1");
    focusedHeading?.focus({ preventScroll: true });
    const observer = new MutationObserver(() => {
      const loadedHeading = mainContent.querySelector<HTMLElement>("h1");
      if (!loadedHeading || loadedHeading === focusedHeading) return;

      const activeElement = document.activeElement;
      if (
        activeElement &&
        mainContent.contains(activeElement) &&
        activeElement !== focusedHeading
      ) {
        observer.disconnect();
        window.clearTimeout(timeout);
        return;
      }

      loadedHeading.focus({ preventScroll: true });
      focusedHeading = loadedHeading;
    });
    const timeout = window.setTimeout(() => observer.disconnect(), 3000);
    observer.observe(mainContent, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, [location.pathname, page.title]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    navLinkRefs.current[0]?.focus();
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setDrawerPath(null);
      menuButtonRef.current?.focus();
    };
    document.addEventListener("keydown", onEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onEscape);
    };
  }, [drawerOpen]);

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
    <div
      className={`app-shell shell-v2${iconOnly ? " is-collapsed" : ""}${drawerOpen ? " is-nav-open" : ""}`}
    >
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar" id="app-sidebar">
        <div className="brand-wrap">
          <button
            type="button"
            className="brand-toggle"
            aria-label={
              isMobile
                ? "Close menu"
                : iconOnly
                  ? "Expand menu"
                  : "Collapse menu"
            }
            aria-expanded={isMobile ? undefined : !iconOnly}
            title={
              isMobile
                ? "Close menu"
                : iconOnly
                  ? "Expand menu"
                  : "Collapse menu"
            }
            onClick={() =>
              isMobile ? closeDrawer() : setCollapsed((value) => !value)
            }
          >
            {!iconOnly ? (
              <img className="brand-logo" src={brandLogoSrc} alt="" />
            ) : (
              <span className="brand-mark" aria-hidden="true">
                <img src="/centrica-sidebar-symbol.png" alt="" />
              </span>
            )}
          </button>
        </div>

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
                {!iconOnly ? (
                  <span className="nav-group-label">{group.label}</span>
                ) : null}
                {group.items.map((item) => {
                  const index = navIndex++;
                  const isInvoiceNavigationItem =
                    item.to === "/invoices" ||
                    item.to === "/invoices?view=cancelled";
                  const isActive =
                    item.to === "/invoices?view=cancelled"
                      ? isCancelledInvoicesPage
                      : location.pathname === "/invoices" &&
                        !isCancelledInvoicesPage;
                  const linkContents = (
                    <>
                      <span className="nav-icon" aria-hidden="true">
                        <NavIcon name={item.icon} />
                      </span>
                      {!iconOnly ? (
                        <span className="nav-link-label">{item.label}</span>
                      ) : null}
                      {!iconOnly && item.prototype ? (
                        <span className="prototype-badge" aria-hidden="true">
                          Prototype
                        </span>
                      ) : null}
                    </>
                  );
                  if (isInvoiceNavigationItem) {
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        aria-current={isActive ? "page" : undefined}
                        aria-label={iconOnly ? item.label : undefined}
                        title={iconOnly ? item.label : undefined}
                        className={isActive ? "nav-link active" : "nav-link"}
                        ref={(element) => {
                          navLinkRefs.current[index] = element;
                        }}
                        onKeyDown={(event) => onNavKeyDown(event, index)}
                        onClick={closeDrawer}
                      >
                        {linkContents}
                      </Link>
                    );
                  }
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      aria-label={iconOnly ? item.label : undefined}
                      title={iconOnly ? item.label : undefined}
                      className={({ isActive }) =>
                        isActive ? "nav-link active" : "nav-link"
                      }
                      ref={(element) => {
                        navLinkRefs.current[index] = element;
                      }}
                      onKeyDown={(event) => onNavKeyDown(event, index)}
                      onClick={closeDrawer}
                    >
                      {linkContents}
                    </NavLink>
                  );
                })}
              </div>
            ))}
          <button
            type="button"
            className="nav-link nav-sign-out"
            aria-label={iconOnly ? "Sign out" : undefined}
            onClick={onLogout}
          >
            <span className="nav-icon" aria-hidden="true">
              <NavIcon name="signOut" />
            </span>
            {!iconOnly ? (
              <span className="nav-link-label">Sign out</span>
            ) : null}
          </button>
        </nav>
      </aside>
      {drawerOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close menu"
          tabIndex={-1}
          onClick={closeDrawer}
        />
      ) : null}

      <main className="main-content" id="main-content">
        <div className="mobile-bar">
          <button
            type="button"
            ref={menuButtonRef}
            className="mobile-menu-button"
            aria-label="Open menu"
            aria-controls="app-sidebar"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerPath(location.pathname)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <img className="mobile-bar-logo" src={brandLogoSrc} alt="" />
        </div>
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
          userId={userId}
          companyId={activeCompanyId}
          canViewActivity={can("accounting.report.view", permissions)}
          canSearchCustomers={can("sales.view", permissions)}
          canSearchVendors={can("purchase.view", permissions)}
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
            <div className="account-theme-row">
              <span>Theme</span>
              <ThemeControl compact />
            </div>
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

        {!invoiceBuilderPage && page.showShellHeading !== false ? (
          <header className={pageHeaderClassName}>
            <div>
              <h1 tabIndex={-1}>{page.title}</h1>
              {page.description ? <p>{page.description}</p> : null}
            </div>
            {invoiceListPage ? (
              <div className="page-header-actions">
                <NavLink className="primary-button" to="/invoices/new">
                  Create Invoice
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
