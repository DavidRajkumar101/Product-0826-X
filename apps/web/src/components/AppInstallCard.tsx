import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n";

const APK_URL = "https://github.com/DavidRajkumar101/Product-0826-X/releases/latest/download/nego-android.apk";
const DISMISS_KEY = "nego.android-install.dismissed";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function AppInstallCard({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [hidden, setHidden] = useState(dismissed);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    const beforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const installed = () => {
      setPromptEvent(null);
      setHidden(true);
    };
    window.addEventListener("beforeinstallprompt", beforeInstall);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", beforeInstall);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (Capacitor.isNativePlatform() || hidden) return null;

  async function installWebApp() {
    if (!promptEvent || busy) return;
    setBusy(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") setHidden(true);
      setPromptEvent(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`app-install-card ${compact ? "compact" : ""}`} aria-labelledby={compact ? "app-install-compact-heading" : "app-install-heading"}>
      <div className="app-install-icon" aria-hidden>↓</div>
      <div className="app-install-copy">
        <span className="section-eyebrow">{t("install.kicker")}</span>
        <h2 id={compact ? "app-install-compact-heading" : "app-install-heading"}>{t("install.title")}</h2>
        <p>{t("install.body")}</p>
        <div className="row wrap app-install-actions">
          <a className="btn" href={APK_URL} target="_blank" rel="noreferrer" download="nego-android.apk">
            {t("install.download")} <span aria-hidden>↓</span>
          </a>
          {promptEvent ? (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => void installWebApp()}>
              {busy ? t("install.opening") : t("install.web")}
            </button>
          ) : null}
        </div>
        <small>{t("install.latest")}</small>
        <details className="install-instructions">
          <summary>{t("install.instructions")}</summary>
          <ol>
            <li>{t("install.step1")}</li>
            <li>{t("install.step2")}</li>
            <li>{t("install.step3")}</li>
          </ol>
        </details>
      </div>
      <button
        type="button"
        className="app-install-dismiss"
        aria-label="Dismiss app installation card"
        title="Dismiss"
        onClick={() => {
          try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* hide for this render only */ }
          setHidden(true);
        }}
      >
        ×
      </button>
    </section>
  );
}
