import type { ReactNode } from "react";
import { NavLink, Outlet } from "react-router-dom";

type AppShellProps = {
  userName: string;
  companyName: string;
  lastLoginAt?: string | null;
  onLogout: () => void;
  companySwitcher?: ReactNode;
  children?: ReactNode;
};

const navItems = [
  { label: "Dashboard", to: "/dashboard" },
  { label: "Invoices", to: "/prototypes/invoices" },
  { label: "Receipts", to: "/prototypes/receipts" },
  { label: "Executive view", to: "/prototypes/executive" },
];

export function AppShell({
  userName,
  companyName,
  lastLoginAt,
  onLogout,
  companySwitcher,
  children,
}: AppShellProps) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-wrap">
          <div className="brand-mark">F</div>
          <div>
            <strong>Finance CRM</strong>
            <small>GST operations</small>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="nav">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                isActive ? "nav-link active" : "nav-link"
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div>
            <strong>{userName}</strong>
            <small>{companyName}</small>
          </div>
          <button type="button" className="ghost-button" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">Operating dashboard</p>
            <h1>Finance workspace</h1>
          </div>
          <div className="topbar-actions">
            {companySwitcher}
            {lastLoginAt ? (
              <div className="topbar-pill">Last login: {lastLoginAt}</div>
            ) : null}
          </div>
        </header>

        {children ?? <Outlet />}
      </main>
    </div>
  );
}

export function DashboardPage({
  state = "ready",
}: {
  state?: "loading" | "empty" | "error" | "ready";
}) {
  if (state === "loading") {
    return (
      <section
        className="panel"
        aria-label="Dashboard content"
        aria-busy="true"
      >
        <p role="status">Loading dashboard…</p>
      </section>
    );
  }
  if (state === "empty") {
    return (
      <section className="panel">
        <p role="status">No finance activity is available for this period.</p>
      </section>
    );
  }
  if (state === "error") {
    return (
      <section className="panel">
        <p role="alert">Dashboard data could not be loaded.</p>
      </section>
    );
  }

  return (
    <section className="workspace-grid">
      <article className="stat-card primary">
        <span>Total receivables</span>
        <strong>₹ 18.2L</strong>
        <small>+8.4% vs last month</small>
      </article>
      <article className="stat-card">
        <span>Pending GST returns</span>
        <strong>3</strong>
        <small>2 due this week</small>
      </article>
      <article className="stat-card">
        <span>Invoice approvals</span>
        <strong>27</strong>
        <small>6 awaiting review</small>
      </article>
      <article className="stat-card">
        <span>Cash position</span>
        <strong>₹ 9.7L</strong>
        <small>Healthy runway</small>
      </article>
    </section>
  );
}
