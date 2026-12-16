import { useState } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { DEMO_ACCOUNTS, useAuth } from "../lib/auth";
import { apiOrigin, getApiOverride, isDevBuild, setApiOverride } from "../lib/config";
import { Brand } from "../components/AppShell";
import { Empty, Toast } from "../components/ui";
import { ProfileEditor } from "../components/ProfileEditor";
import { AddressBook } from "../components/AddressBook";
import { AppInstallCard } from "../components/AppInstallCard";
import { LanguageSelector } from "../components/LanguageSelector";
import { useI18n } from "../lib/i18n";
import { Icon, type IconName } from "../components/Icon";
import { useTheme } from "../lib/theme";
import { NotificationPreferencesPanel } from "../components/notifications";
import { useResetCoachmarks } from "../components/Coachmark";

const ROLES = [
  { key: "CUSTOMER", label: "Customer", hint: "shop & bid", icon: "bag" },
  { key: "MERCHANT", label: "Merchant", hint: "counter & offers", icon: "store" },
  { key: "RIDER", label: "Rider", hint: "pickups & drops", icon: "scooter" },
  { key: "ADMIN", label: "Admin", hint: "city ops", icon: "chart" },
] as const;

export function Login() {
  const { login, user } = useAuth();
  const { t } = useI18n();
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
      <div className="auth-layout">
        <motion.section className="auth-story" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
          <span className="auth-story-badge"><span className="live-dot" /> Chennai’s neighbourhood market</span>
          <h1>Local shopping.<br /><em>Beautifully</em> connected.</h1>
          <p>Discover trusted shops, name your price, follow every delivery and speak directly with your rider—all in one place.</p>
          <div className="auth-story-points">
            <div><span><Icon name="globe" size={18} /></span><p><strong>Local first</strong><small>Real shops within a kilometre</small></p></div>
            <div><span><Icon name="bids" size={18} /></span><p><strong>Your price</strong><small>Customer-driven price discovery</small></p></div>
            <div><span><Icon name="shield" size={18} /></span><p><strong>Secure by design</strong><small>Protected orders and handoffs</small></p></div>
          </div>
          <div className="auth-quote">“The market around the corner, now at your fingertips.”</div>
        </motion.section>

        <motion.div className="auth-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <Brand />
          <div className="auth-card-heading">
            <span className="section-eyebrow">WELCOME BACK</span>
            <h1>Sign in to nego</h1>
            <p className="lead">Choose your surface and sign in securely with your phone.</p>
          </div>

          <div className="auth-language">
            <span className="section-eyebrow">{t("language.title")}</span>
            <LanguageSelector />
          </div>

          {user ? <p className="signed-in-note"><span className="live-dot" /> Signed in as {user.role.toLowerCase()} · {user.phone}</p> : null}

          <div className="tabs auth-role-tabs">
            {ROLES.map((entry) => (
              <button key={entry.key} className={role === entry.key ? "active" : ""} onClick={() => setRole(entry.key)}>
                {entry.label}
              </button>
            ))}
          </div>

          <form className="auth-form" onSubmit={(event) => { event.preventDefault(); void signIn(); }}>
            <div className="field phone-field">
              <label>Mobile number</label>
              <div><span>+91</span><input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="90000 00001" inputMode="tel" autoComplete="tel" /></div>
              {isDevBuild ? (
                <span className="hint">Demo {role.toLowerCase()} number: {DEMO_ACCOUNTS[role]} · OTP 123456</span>
              ) : null}
            </div>
            {error ? <p className="small error-text">{error}</p> : null}
            <button className="btn block auth-submit" disabled={busy || phone.replace(/\D/g, "").length < 10}>
              {busy ? <><span className="loading-spinner light" /> Signing you in…</> : <>Continue securely <span>→</span></>}
            </button>
          </form>

          {isDevBuild ? (
            <>
              <div className="auth-divider"><span>ONE-TAP DEMO</span></div>
              <div className="demo-grid">
                {ROLES.map((entry) => (
                  <button key={entry.key} className="demo-btn" disabled={busy} onClick={() => signIn(DEMO_ACCOUNTS[entry.key], entry.key)}>
                    <span className="demo-icon"><Icon name={entry.icon} size={20} /></span>
                    <span className="demo-copy"><strong>{entry.label}</strong><span>{entry.hint}</span></span>
                    <span className="demo-arrow">→</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <p className="auth-privacy"><Icon name="lock" size={12} className="icon-inline" /> OTP protected · No password needed</p>
          {getApiOverride() ? (
            <button
              type="button"
              className="btn ghost sm auth-connection-reset"
              title={`Saved override: ${getApiOverride()}`}
              onClick={() => {
                setApiOverride("");
                window.location.reload();
              }}
            >
              Connection issue? Reset server override
            </button>
          ) : null}
        </motion.div>
      </div>
      <Toast message={toast} />
    </div>
  );
}

export function Account() {
  const { user, token, logout } = useAuth();
  const { t } = useI18n();
  const { choice, setChoice } = useTheme();
  const navigate = useNavigate();
  const resetCoachmarks = useResetCoachmarks();
  const [apiHost, setApiHost] = useState(getApiOverride());
  const [saved, setSaved] = useState(false);
  const [coachmarksReset, setCoachmarksReset] = useState(false);
  const [addressCount, setAddressCount] = useState<number | undefined>();

  if (!user) {
    return (
      <div className="page">
        <Empty glyph="user" title="Not signed in" hint="Sign in with your mobile number to continue." />
        <button className="btn" style={{ justifySelf: "center" }} onClick={() => navigate("/login")}>
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="page">
      {user.role === "CUSTOMER" && token ? (
        <>
          <ProfileEditor token={token} phone={user.phone} addressCount={addressCount} />
          <AddressBook token={token} onChange={(addresses) => setAddressCount(addresses.length)} />
        </>
      ) : (
        <section className="panel stack">
          <div className="row">
            <div className="shop-avatar" style={{ fontSize: 20 }}>{user.role.slice(0, 1)}</div>
            <div>
              <h2 style={{ fontSize: 20 }}>{user.phone}</h2>
              <p className="small muted">{user.role.toLowerCase()} account</p>
            </div>
          </div>
          <div className="pill-row"><span className="badge">{user.role}</span><span className="badge neutral">Chennai pilot</span></div>
        </section>
      )}

      <AppInstallCard />

      <NotificationPreferencesPanel role={user.role} />

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Tips</h2>
        <p className="small muted">Coachmarks explain key features once. Replay them any time.</p>
        <div>
          <button
            className="btn secondary sm"
            onClick={() => { resetCoachmarks(); setCoachmarksReset(true); }}
          >
            {coachmarksReset ? "Coachmarks will replay" : "Replay coachmarks"}
          </button>
        </div>
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>{t("language.title")}</h2>
        <p className="small muted">{t("language.subtitle")}</p>
        <LanguageSelector />
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Appearance</h2>
        <p className="small muted">Auto follows your system setting. Pick light or dark to apply it instantly across every surface.</p>
        <div className="segmented" role="group" aria-label="Appearance">
          {(["auto", "light", "dark"] as const).map((option) => (
            <button key={option} className={choice === option ? "active" : ""} onClick={() => setChoice(option)}>
              <Icon name={option === "dark" ? "moon" : "sun"} size={15} />
              {option === "auto" ? "Auto" : option === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Switch surface</h2>
        <p className="small muted">
          This single web app hosts all three sides of the marketplace. Signing in with another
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
          <button className="btn secondary" onClick={() => navigate("/help")}>
            Help & Support
          </button>
        </div>
      </section>

      <details className="panel stack advanced-connection" open={isDevBuild}>
        <summary>
          <Icon name="globe" size={16} />
          <span>Advanced · Connection</span>
          <span className="advanced-connection-caret" aria-hidden>▾</span>
        </summary>
        <p className="small muted">
          This build currently connects to <strong>{apiOrigin() || "this site's API proxy"}</strong>.
          Public builds need no network setup. For local development only, an optional override can use
          <code> http://10.0.2.2:3000 </code> on an emulator or your computer&apos;s LAN address on a phone.
        </p>
        <div className="row connection-row">
          <input
            className="field"
            style={{ flex: 1, border: "1px solid var(--line)", borderRadius: 11, padding: 11 }}
            value={apiHost}
            placeholder="Optional development API override"
            inputMode="url"
            onChange={(event) => setApiHost(event.target.value)}
          />
          <button
            className="btn connection-save"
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
      </details>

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
