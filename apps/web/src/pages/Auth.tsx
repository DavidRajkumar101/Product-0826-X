import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { DEMO_ACCOUNTS, useAuth } from "../lib/auth";
import { getApiOverride, setApiOverride } from "../lib/config";
import { Brand } from "../components/AppShell";
import { Empty, Toast } from "../components/ui";

const ROLES = [
  { key: "CUSTOMER", label: "Customer", hint: "shop & bid" },
  { key: "MERCHANT", label: "Merchant", hint: "counter & offers" },
  { key: "RIDER", label: "Rider", hint: "pickups & drops" },
  { key: "ADMIN", label: "Admin", hint: "city ops" },
] as const;

export function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<(typeof ROLES)[number]["key"]>("CUSTOMER");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function signIn(targetPhone?: string, targetRole?: string) {
    setBusy(true);
    setError(null);
    try {
      const next = await login(targetPhone ?? phone, targetRole ?? role);
      setToast(`Signed in as ${next.role.toLowerCase()}`);
      navigate(
        next.role === "MERCHANT" ? "/merchant" : next.role === "RIDER" ? "/rider" : next.role === "ADMIN" ? "/admin" : "/",
      );
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <Brand />
        <h1>Welcome to nego</h1>
        <p className="lead">
          Your neighbourhood market in Chennai. Sign in with a phone number; OTP is fixed in dev mode.
        </p>

        {user ? (
          <p className="small muted" style={{ marginTop: 12 }}>
            Signed in as {user.role.toLowerCase()} · {user.phone}
          </p>
        ) : null}

        <div className="tabs" style={{ marginTop: 18 }}>
          {ROLES.map((entry) => (
            <button
              key={entry.key}
              className={role === entry.key ? "active" : ""}
              onClick={() => setRole(entry.key)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <form
          style={{ display: "grid", gap: 12, marginTop: 18 }}
          onSubmit={(event) => {
            event.preventDefault();
            void signIn();
          }}
        >
          <div className="field">
            <label>Mobile number</label>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+91 90000 00001"
              inputMode="tel"
              autoComplete="tel"
            />
            <span className="hint">
              The {role.toLowerCase()} demo number is {DEMO_ACCOUNTS[role]}.
            </span>
          </div>
          {error ? <p className="small" style={{ color: "var(--danger)" }}>{error}</p> : null}
          <button className="btn block" disabled={busy || phone.replace(/\D/g, "").length < 10}>
            {busy ? "Signing in…" : "Send code & sign in"}
          </button>
        </form>

        <p className="hint" style={{ marginTop: 16, textTransform: "uppercase", letterSpacing: "0.08em" }}>
          One-tap demo
        </p>
        <div className="demo-grid">
          {ROLES.map((entry) => (
            <button
              key={entry.key}
              className="demo-btn"
              disabled={busy}
              onClick={() => signIn(DEMO_ACCOUNTS[entry.key], entry.key)}
            >
              <strong>{entry.label}</strong>
              <span>{entry.hint}</span>
            </button>
          ))}
        </div>
      </div>
      <Toast message={toast} />
    </div>
  );
}

export function Account() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [apiHost, setApiHost] = useState(getApiOverride());
  const [saved, setSaved] = useState(false);

  if (!user) {
    return (
      <div className="page">
        <Empty glyph="👤" title="Not signed in" hint="Sign in with a demo account to continue." />
        <button className="btn" style={{ justifySelf: "center" }} onClick={() => navigate("/login")}>
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="page">
      <section className="panel stack">
        <div className="row">
          <div className="shop-avatar" style={{ fontSize: 20 }}>
            {user.role.slice(0, 1)}
          </div>
          <div>
            <h2 style={{ fontSize: 20 }}>{user.phone}</h2>
            <p className="small muted">{user.role.toLowerCase()} account</p>
          </div>
        </div>
        <div className="pill-row">
          <span className="badge">{user.role}</span>
          <span className="badge neutral">Chennai pilot</span>
        </div>
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Switch surface</h2>
        <p className="small muted">
          This single web app hosts all three sides of the marketplace. Signing in with another demo
          account switches surfaces without deleting your session history.
        </p>
        <div className="row wrap">
          <button className="btn secondary" onClick={() => navigate("/")}>
            Customer storefront
          </button>
          <button className="btn secondary" onClick={() => navigate("/merchant")}>
            Merchant counter
          </button>
          <button className="btn secondary" onClick={() => navigate("/rider")}>
            Rider runs
          </button>
          <button className="btn secondary" onClick={() => navigate("/admin")}>
            City ops
          </button>
        </div>
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Connection</h2>
        <p className="small muted">
          The native app reaches the backend over your network. On an Android emulator the default is
          the host loopback; on a physical device set your computer&apos;s LAN address.
        </p>
        <div className="row">
          <input
            className="field"
            style={{ flex: 1, border: "1px solid var(--line)", borderRadius: 11, padding: 11 }}
            value={apiHost}
            placeholder="e.g. http://192.168.1.10:3000"
            inputMode="url"
            onChange={(event) => setApiHost(event.target.value)}
          />
          <button
            className="btn"
            onClick={() => {
              setApiOverride(apiHost);
              setSaved(true);
              window.setTimeout(() => window.location.reload(), 400);
            }}
          >
            Save & reload
          </button>
        </div>
        {saved ? <p className="hint">Saved — reloading to apply.</p> : null}
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Session</h2>
        <button
          className="btn danger"
          onClick={() => {
            logout();
            navigate("/login");
          }}
        >
          Sign out
        </button>
      </section>
    </div>
  );
}
