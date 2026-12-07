import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { TopbarNotifications } from "./TopbarNotifications";
import { TopbarInvoiceSearch } from "./TopbarInvoiceSearch";
import "./topbar.css";

export type TopbarCompany = {
  id: string;
  name: string;
  gstin?: string;
};

type Crumb = { label: string; to?: string };

type Props = {
  trail: Crumb[];
  companies: TopbarCompany[];
  activeCompanyId: string;
  onCompanyChange: (companyId: string) => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  userName: string;
  userId?: string;
  companyId: string;
  canViewActivity?: boolean;
  canSearchCustomers: boolean;
  canSearchVendors: boolean;
  onUserMenu?: () => void;
  userMenuOpen?: boolean;
};

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

function Chevron() {
  return (
    <svg
      className="topbar-chevron"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CompanyIdentity({ company }: { company: TopbarCompany }) {
  return (
    <>
      <span className="topbar-monogram" aria-hidden="true">
        {initialsOf(company.name)}
      </span>
      <span className="topbar-company-text">
        <span className="topbar-company-name">{company.name}</span>
        {company.gstin ? (
          <span className="topbar-company-gstin">{company.gstin}</span>
        ) : null}
      </span>
    </>
  );
}

function CompanySwitcher({
  companies,
  activeCompanyId,
  onCompanyChange,
}: Pick<Props, "companies" | "activeCompanyId" | "onCompanyChange">) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const active =
    companies.find((company) => company.id === activeCompanyId) ?? companies[0];

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!active) return null;

  if (companies.length < 2) {
    return (
      <div className="topbar-company is-static" aria-label="Current company">
        <CompanyIdentity company={active} />
      </div>
    );
  }

  return (
    <div className="topbar-switcher" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="topbar-company"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <CompanyIdentity company={active} />
        <span className="sr-only">. Switch company</span>
        <Chevron />
      </button>
      {open ? (
        <div
          className="topbar-menu"
          id={menuId}
          role="group"
          aria-label="Companies"
        >
          {companies.map((company) => {
            const selected = company.id === active.id;
            return (
              <button
                type="button"
                key={company.id}
                className="topbar-menu-item"
                aria-current={selected ? "true" : undefined}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                  if (!selected) onCompanyChange(company.id);
                }}
              >
                <CompanyIdentity company={company} />
                {selected ? (
                  <svg
                    className="topbar-check"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function AppTopbar({
  trail,
  companies,
  activeCompanyId,
  onCompanyChange,
  theme,
  onToggleTheme,
  userName,
  userId,
  companyId,
  canViewActivity = false,
  canSearchCustomers,
  canSearchVendors,
  onUserMenu,
  userMenuOpen = false,
}: Props) {
  const nextTheme = theme === "dark" ? "light" : "dark";
  const userContent = (
    <>
      <span className="topbar-avatar" aria-hidden="true">
        {initialsOf(userName)}
      </span>
      <span className="topbar-user-name">{userName}</span>
    </>
  );

  return (
    <header className="app-topbar">
      <nav className="topbar-trail" aria-label="Breadcrumbs">
        <ol>
          {trail.map((crumb, index) => {
            const isCurrent = index === trail.length - 1;
            return (
              <Fragment key={`${crumb.label}-${index}`}>
                {index > 0 ? (
                  <li className="topbar-separator" aria-hidden="true">
                    /
                  </li>
                ) : null}
                <li>
                  {crumb.to && !isCurrent ? (
                    <Link to={crumb.to}>{crumb.label}</Link>
                  ) : (
                    <span aria-current={isCurrent ? "page" : undefined}>
                      {crumb.label}
                    </span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </nav>

      <TopbarInvoiceSearch
        companyId={companyId}
        canSearchCustomers={canSearchCustomers}
        canSearchVendors={canSearchVendors}
      />

      <div className="topbar-actions">
        <CompanySwitcher
          companies={companies}
          activeCompanyId={activeCompanyId}
          onCompanyChange={onCompanyChange}
        />
        {canViewActivity && userId && companyId ? (
          <TopbarNotifications
            key={`${userId}:${companyId}`}
            userId={userId}
            companyId={companyId}
          />
        ) : null}
        <button
          type="button"
          className="topbar-icon-button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${nextTheme} theme`}
          title={`Switch to ${nextTheme} theme`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            {theme === "dark" ? (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
              </>
            ) : (
              <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
            )}
          </svg>
        </button>
        {onUserMenu ? (
          <button
            type="button"
            className="topbar-user"
            aria-haspopup="menu"
            aria-expanded={userMenuOpen}
            onClick={onUserMenu}
          >
            {userContent}
          </button>
        ) : (
          <div className="topbar-user">{userContent}</div>
        )}
      </div>
    </header>
  );
}
