import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../lib/ThemeContext";
import { api } from "../api/client";

const NAV = [
  {
    to: "/dashboard", label: "Overview", group: "My work", end: true,
    icon: <><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></>
  },
  {
    to: "/dashboard/queue", label: "Review queue", group: "My work", badge: true,
    icon: <><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1.5"/><circle cx="3.5" cy="12" r="1.5"/><circle cx="3.5" cy="18" r="1.5"/></>
  },
  {
    to: "/dashboard/decisions", label: "My decisions", group: "My work",
    icon: <><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></>
  },
  {
    to: "/dashboard/search", label: "Search claims", group: "My work",
    icon: <><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></>
  },
  {
    to: "/dashboard/upload", label: "Upload claims", group: "My work",
    icon: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></>
  },
  {
    to: "/dashboard/models", label: "How the AI works", group: "Intelligence",
    icon: <><path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/></>
  },
  {
    to: "/dashboard/system", label: "System status", group: "Admin", adminOnly: true,
    icon: <><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/></>
  },
  {
    to: "/dashboard/users", label: "User management", group: "Admin", adminOnly: true, pendingBadge: true,
    icon: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>
  },
];

export default function Layout() {
  const { user, logout, isAdmin } = useAuth();
  const { theme, toggle } = useTheme();
  const loc = useLocation();
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (!isAdmin) return;
    api.pendingCount().then((r) => setPending(r.count || 0)).catch(() => {});
    const t = setInterval(() => {
      api.pendingCount().then((r) => setPending(r.count || 0)).catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, [isAdmin]);

  const items = NAV.filter((n) => !n.adminOnly || isAdmin);
  const groups = [...new Set(items.map((n) => n.group))];
  const current = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))?.label || "Overview";

  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <div className="brand-row">
            <div className="logo-box">M</div>
            <div>
              <div className="brand-name">MediGuard</div>
              <div className="brand-sub">Claim review portal</div>
            </div>
          </div>
        </div>

        <nav>
          {groups.map((g) => (
            <div key={g}>
              <div className="nav-section">{g}</div>
              {items.filter((n) => n.group === g).map((n) => (
                <NavLink
                  key={n.to} to={n.to} end={n.end}
                  className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
                >
                  <span className="nav-ic">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{n.icon}</svg>
                  </span>
                  {n.label}
                  {n.pendingBadge && pending > 0 && (
                    <span className="nav-badge" style={{ background: "var(--bad)", color: "#fff", marginLeft: "auto" }}>{pending}</span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidefoot">
          <div className="reviewer">
            <div className="avatar">{(user?.name || "?").slice(0, 2).toUpperCase()}</div>
            <div>
              <div className="rev-name">{user?.name}</div>
              <div className="rev-role">{user?.role}</div>
            </div>
          </div>
          <button className="logout-btn" onClick={logout}>Sign out</button>
        </div>
      </aside>

      <main>
        <div className="topbar">
          <div className="crumb">MediGuard · <b>{current}</b></div>
          <div className="topbar-right">
            <span className="status-chip">
              <span className="status-dot" /> Live
            </span>
            <button className="theme-toggle" onClick={toggle} title={theme === "light" ? "Switch to dark" : "Switch to light"}>
              <span className="toggle-thumb">{theme === "light" ? "☀️" : "🌙"}</span>
            </button>
          </div>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
