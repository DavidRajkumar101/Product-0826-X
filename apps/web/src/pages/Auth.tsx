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
      setToast(t("auth.signedInToast", { role: t(`role.${next.role.toLowerCase()}.label`) }));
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
          <span className="auth-story-badge"><span className="live-dot" /> {t("auth.storyBadge")}</span>
          <h1>{t("auth.storyTitle")}<br /><em>{t("auth.storyTitleAccent")}</em> {t("auth.storyTitleEnd")}</h1>
          <p>{t("auth.storyText")}</p>
          <div className="auth-story-points">
            <div><span><Icon name="globe" size={18} /></span><p><strong>{t("auth.storyLocalTitle")}</strong><small>{t("auth.storyLocalText")}</small></p></div>
            <div><span><Icon name="bids" size={18} /></span><p><strong>{t("auth.storyPriceTitle")}</strong><small>{t("auth.storyPriceText")}</small></p></div>
            <div><span><Icon name="shield" size={18} /></span><p><strong>{t("auth.storySecureTitle")}</strong><small>{t("auth.storySecureText")}</small></p></div>
          </div>
          <div className="auth-quote">{t("auth.storyQuote")}</div>
        </motion.section>

        <motion.div className="auth-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <Brand />
          <div className="auth-card-heading">
            <span className="section-eyebrow">{t("auth.welcome")}</span>
            <h1>{t("auth.title")}</h1>
            <p className="lead">{t("auth.lead")}</p>
          </div>

          <div className="auth-language">
            <span className="section-eyebrow">{t("language.title")}</span>
            <LanguageSelector />
          </div>

          {user ? <p className="signed-in-note"><span className="live-dot" /> {t("auth.signedInNote", { role: t(`role.${user.role.toLowerCase()}.label`), phone: user.phone })}</p> : null}

          <div className="tabs auth-role-tabs">
            {ROLES.map((entry) => (
              <button key={entry.key} className={role === entry.key ? "active" : ""} onClick={() => setRole(entry.key)}>
                {t(`role.${entry.key.toLowerCase()}.label`)}
              </button>
            ))}
          </div>

          <form className="auth-form" onSubmit={(event) => { event.preventDefault(); void signIn(); }}>
            <div className="field phone-field">
              <label>{t("auth.mobile")}</label>
              <div><span>+91</span><input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="90000 00001" inputMode="tel" autoComplete="tel" /></div>
              {isDevBuild ? (
                <span className="hint">Demo {role.toLowerCase()} number: {DEMO_ACCOUNTS[role]} · OTP 123456</span>
              ) : null}
            </div>
            {error ? <p className="small error-text">{error}</p> : null}
            <button className="btn block auth-submit" disabled={busy || phone.replace(/\D/g, "").length < 10}>
              {busy ? <><span className="loading-spinner light" /> {t("auth.signingIn")}</> : <>{t("auth.continueSecure")} <span>→</span></>}
            </button>
          </form>

          {isDevBuild ? (
            <>
              <div className="auth-divider"><span>{t("auth.demoDivider")}</span></div>
              <div className="demo-grid">
                {ROLES.map((entry) => (
                  <button key={entry.key} className="demo-btn" disabled={busy} onClick={() => signIn(DEMO_ACCOUNTS[entry.key], entry.key)}>
                    <span className="demo-icon"><Icon name={entry.icon} size={20} /></span>
                    <span className="demo-copy"><strong>{t(`role.${entry.key.toLowerCase()}.label`)}</strong><span>{t(`role.${entry.key.toLowerCase()}.hint`)}</span></span>
                    <span className="demo-arrow">→</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <p className="auth-privacy"><Icon name="lock" size={12} className="icon-inline" /> {t("auth.otpPrivacy")}</p>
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
        <Empty glyph="user" title={t("auth.notSignedIn")} hint={t("auth.notSignedInHint")} />
        <button className="btn" style={{ justifySelf: "center" }} onClick={() => navigate("/login")}>
          {t("auth.signIn")}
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
        <h2 style={{ fontSize: 17 }}>{t("account.tips")}</h2>
        <p className="small muted">{t("account.tipsText")}</p>
        <div>
          <button
            className="btn secondary sm"
            onClick={() => { resetCoachmarks(); setCoachmarksReset(true); }}
          >
            {coachmarksReset ? t("account.replayDone") : t("account.replay")}
          </button>
        </div>
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>{t("language.title")}</h2>
        <p className="small muted">{t("language.subtitle")}</p>
        <LanguageSelector />
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>{t("account.appearance")}</h2>
        <p className="small muted">{t("account.appearanceText")}</p>
        <div className="segmented" role="group" aria-label={t("account.appearance")}>
          {(["auto", "light", "dark"] as const).map((option) => (
            <button key={option} className={choice === option ? "active" : ""} onClick={() => setChoice(option)}>
              <Icon name={option === "dark" ? "moon" : "sun"} size={15} />
              {option === "auto" ? t("account.auto") : option === "light" ? t("account.light") : t("account.dark")}
            </button>
          ))}
        </div>
      </section>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>{t("account.switchSurface")}</h2>
        <p className="small muted">{t("account.switchText")}</p>
        <div className="row wrap">
          <button className="btn secondary" onClick={() => navigate("/")}>
            {t("account.customerSurface")}
          </button>
          <button className="btn secondary" onClick={() => navigate("/merchant")}>
            {t("account.merchantSurface")}
          </button>
          <button className="btn secondary" onClick={() => navigate("/rider")}>
            {t("account.riderSurface")}
          </button>
          <button className="btn secondary" onClick={() => navigate("/admin")}>
            {t("account.adminSurface")}
          </button>
          <button className="btn secondary" onClick={() => navigate("/help")}>
            {t("account.help")}
          </button>
        </div>
      </section>

      <details className="panel stack advanced-connection" open={isDevBuild}>
        <summary>
          <Icon name="globe" size={16} />
          <span>{t("account.advanced")}</span>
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
            {t("account.saveReload")}
          </button>
        </div>
        {saved ? <p className="hint">{t("account.savedReload")}</p> : null}
      </details>

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>{t("account.session")}</h2>
        <button
          className="btn danger"
          onClick={() => {
            logout();
            navigate("/login");
          }}
        >
          {t("account.signOut")}
        </button>
      </section>
    </div>
  );
}
