import { useEffect, useState, useRef } from "react";
import { NavLink, useLocation as useRouterLocation, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { isDevBuild } from "../lib/config";
import { useLocation } from "../lib/location";
import { rupees } from "../lib/format";
import { useTheme } from "../lib/theme";
import { Icon, type IconName } from "./Icon";
import { CoachmarkProvider } from "./Coachmark";
import { MorphSheet, haptic } from "./motion";
import { CartSheetContent } from "./CartSheetContent";
import { NotificationsProvider, NotificationBell, ToastStack, PermissionGate } from "./notifications";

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

const THEME_CYCLE: Array<{ choice: "auto" | "light" | "dark"; icon: IconName; label: string }> = [
  { choice: "auto", icon: "sun", label: "Appearance: auto" },
  { choice: "light", icon: "sun", label: "Appearance: light" },
  { choice: "dark", icon: "moon", label: "Appearance: dark" },
];

export function AppShell({ children }: { children: ReactNode }) {
  // CoachmarkProvider wraps the entire app shell to enable contextual coachmarks
  const { user } = useAuth();
  const { location, locating, locationError, useMyLocation } = useLocation();
  const { count, subtotalPaise } = useCart();
  const { choice, setChoice } = useTheme();
  const navigate = useNavigate();
  const route = useRouterLocation();
  const [condensed, setCondensed] = useState(false);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const fabRef = useRef<HTMLButtonElement>(null);
  const themeToggle = THEME_CYCLE.find((t) => t.choice === choice) ?? THEME_CYCLE[0]!;
  const nextTheme = THEME_CYCLE[(THEME_CYCLE.indexOf(themeToggle) + 1) % THEME_CYCLE.length]!;

  useEffect(() => {
    const onScroll = () => setCondensed(window.scrollY > 48);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const role = user?.role ?? "CUSTOMER";
  const home = ROLE_HOME[role] ?? "/";

  return (
    <CoachmarkProvider>
      <NotificationsProvider>
      <div className="app-shell">
        <ToastStack />
        <PermissionGate />
        <header className={`topbar ${condensed ? "condensed" : ""}`}>
          <NavLink to={home} aria-label="nego home">
            <Brand />
          </NavLink>
        <div className="topbar-spacer" />
        {role === "CUSTOMER" ? (
          <button className="location-chip" onClick={useMyLocation} title={`Use current GPS location. Current: ${location.label}`}>
            <Icon name="pin" size={16} />
            <span>
              <strong>{locating ? "Locating…" : location.label}</strong>
            </span>
          </button>
        ) : (
          <span className="badge accent">{role.toLowerCase()}</span>
        )}
        {user ? <NotificationBell /> : null}
        <button
          className="icon-btn"
          title={nextTheme.label}
          aria-label={nextTheme.label}
          onClick={() => setChoice(nextTheme.choice)}
        >
          <Icon name={themeToggle.icon} size={20} />
        </button>
        <button
          className="icon-btn"
          title={user ? "Account" : "Sign in"}
          onClick={() => navigate(user ? "/account" : "/login")}
        >
          <Icon name={user ? "user" : "logout"} size={20} />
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
        <>
          <button
            ref={fabRef}
            className="cart-fab"
            onClick={() => { void haptic("medium"); setCartSheetOpen(true); }}
            aria-label={`View cart, ${count} items, ${rupees(subtotalPaise)}`}
          >
            <Icon name="cart" size={20} />
            <span>{count} item{count === 1 ? "" : "s"}</span>
            <strong>{rupees(subtotalPaise)}</strong>
            <span className="cart-fab-cta">View cart</span>
            <Icon name="chevronRight" size={16} />
          </button>
          <MorphSheet
            isOpen={cartSheetOpen}
            onClose={() => setCartSheetOpen(false)}
            fabRef={fabRef}
          >
            <CartSheetContent onClose={() => setCartSheetOpen(false)} />
          </MorphSheet>
        </>
      ) : null}

      <nav className="bottom-nav">
        {role === "CUSTOMER" ? (
          <>
            <NavItem to="/" icon="home" label="Home" end />
            <NavItem to="/search" icon="search" label="Search" />
            <NavItem to="/cart" icon="cart" label="Cart" badge={count} />
            <NavItem to="/bids" icon="bids" label="Bids" />
            <NavItem to="/orders" icon="orders" label="Orders" />
            <NavItem to="/account" icon="user" label="You" />
          </>
        ) : null}
        {role === "MERCHANT" ? (
          <>
            <NavItem to="/merchant" icon="receipt" label="Counter" />
            <NavItem to="/account" icon="user" label="You" />
          </>
        ) : null}
        {role === "RIDER" ? (
          <>
            <NavItem to="/rider" icon="scooter" label="Runs" />
            <NavItem to="/account" icon="user" label="You" />
          </>
        ) : null}
        {role === "ADMIN" ? (
          <>
            <NavItem to="/admin" icon="chart" label="Ops" />
            <NavItem to="/account" icon="user" label="You" />
          </>
        ) : null}
      </nav>
    </div>
      </NotificationsProvider>
  </CoachmarkProvider>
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
  icon: IconName;
  label: string;
  end?: boolean;
  badge?: number;
}) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? "active" : "")}>
      <span className="nav-icon"><Icon name={icon} size={22} /></span>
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
        <div className="glyph"><Icon name="lock" size={26} /></div>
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
        <div className="glyph"><Icon name="compass" size={26} /></div>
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
