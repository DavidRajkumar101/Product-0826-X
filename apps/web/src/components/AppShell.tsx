import { useEffect, useState } from "react";
import { NavLink, useLocation as useRouterLocation, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { isDevBuild } from "../lib/config";
import { useLocation } from "../lib/location";
import { rupees } from "../lib/format";

const ROLE_HOME: Record<string, string> = {
  CUSTOMER: "/",
  MERCHANT: "/merchant",
  RIDER: "/rider",
  ADMIN: "/admin",
};

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <div className="brand-mark">n</div>
      {compact ? null : (
        <div>
          <div className="brand-name">nego</div>
          <div className="brand-sub">neighbourhood market</div>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { location, locating, locationError, useMyLocation } = useLocation();
  const { count, subtotalPaise } = useCart();
  const navigate = useNavigate();
  const route = useRouterLocation();
  const [condensed, setCondensed] = useState(false);

  useEffect(() => {
    const onScroll = () => setCondensed(window.scrollY > 48);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const role = user?.role ?? "CUSTOMER";
  const home = ROLE_HOME[role] ?? "/";

  return (
    <div className="app-shell">
      <header className={`topbar ${condensed ? "condensed" : ""}`}>
        <NavLink to={home} aria-label="nego home">
          <Brand />
        </NavLink>
        <div className="topbar-spacer" />
        {role === "CUSTOMER" ? (
          <button className="location-chip" onClick={useMyLocation} title={`Use current GPS location. Current: ${location.label}`}>
            <span aria-hidden>📍</span>
            <span>
              <strong>{locating ? "Locating…" : location.label}</strong>
            </span>
          </button>
        ) : (
          <span className="badge accent">{role.toLowerCase()}</span>
        )}
        <button
          className="icon-btn"
          title={user ? "Account" : "Sign in"}
          onClick={() => navigate(user ? "/account" : "/login")}
        >
          {user ? "👤" : "→"}
        </button>
      </header>

      {locationError && role === "CUSTOMER" ? (
        <div className="location-alert" role="alert">
          <span>{locationError} Currently showing {location.label}.</span>
          <button className="btn sm secondary" onClick={useMyLocation} disabled={locating}>Retry</button>
        </div>
      ) : null}

      {children}

      {role === "CUSTOMER" && count > 0 && route.pathname !== "/cart" && !route.pathname.startsWith("/shops/") ? (
        <button className="cart-fab" onClick={() => navigate("/cart")} aria-label={`View cart, ${count} items, ${rupees(subtotalPaise)}`}>
          <span>🛒 {count} item{count === 1 ? "" : "s"}</span>
          <strong>{rupees(subtotalPaise)}</strong>
          <span className="cart-fab-cta">View cart →</span>
        </button>
      ) : null}

      <nav className="bottom-nav">
        {role === "CUSTOMER" ? (
          <>
            <NavItem to="/" icon="🏠" label="Home" end />
            <NavItem to="/search" icon="⌕" label="Search" />
            <NavItem to="/cart" icon="🛒" label="Cart" badge={count} />
            <NavItem to="/bids" icon="🤝" label="Bids" />
            <NavItem to="/orders" icon="📦" label="Orders" />
            <NavItem to="/account" icon="👤" label="You" />
          </>
        ) : null}
        {role === "MERCHANT" ? (
          <>
            <NavItem to="/merchant" icon="🧾" label="Counter" />
            <NavItem to="/account" icon="👤" label="You" />
          </>
        ) : null}
        {role === "RIDER" ? (
          <>
            <NavItem to="/rider" icon="🛵" label="Runs" />
            <NavItem to="/account" icon="👤" label="You" />
          </>
        ) : null}
        {role === "ADMIN" ? (
          <>
            <NavItem to="/admin" icon="📊" label="Ops" />
            <NavItem to="/account" icon="👤" label="You" />
          </>
        ) : null}
      </nav>
    </div>
  );
}

function NavItem({
  to,
  icon,
  label,
  end,
  badge,
}: {
  to: string;
  icon: string;
  label: string;
  end?: boolean;
  badge?: number;
}) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? "active" : "")}>
      <span className="nav-icon">{icon}</span>
      <span>{label}</span>
      {badge ? <span className="nav-badge">{badge}</span> : null}
    </NavLink>
  );
}

export function AuthGate({ children, role }: { children: ReactNode; role?: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  if (!user) {
    return (
      <div className="empty" style={{ marginTop: 40 }}>
        <div className="glyph">🔐</div>
        <strong>Sign in to continue</strong>
        {isDevBuild ? <p className="small">Use a demo account to explore the marketplace.</p> : null}
        <button className="btn" onClick={() => navigate("/login")}>
          Sign in
        </button>
      </div>
    );
  }
  if (role && user.role !== role && user.role !== "ADMIN") {
    return (
      <div className="empty" style={{ marginTop: 40 }}>
        <div className="glyph">🧭</div>
        <strong>This area is for {role.toLowerCase()}s</strong>
        <p className="small">You are signed in as {user.role.toLowerCase()}.</p>
        <button className="btn secondary" onClick={() => navigate(ROLE_HOME[user.role] ?? "/")}>
          Go to my area
        </button>
      </div>
    );
  }
  return <>{children}</>;
}
