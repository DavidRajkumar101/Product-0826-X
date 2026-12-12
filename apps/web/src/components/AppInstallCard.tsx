import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";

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
        <span className="section-eyebrow">TAKE NEGO WITH YOU</span>
        <h2 id={compact ? "app-install-compact-heading" : "app-install-heading"}>Get the nego app</h2>
        <p>Faster access, precise GPS and order updates on your Android phone.</p>
        <div className="row wrap app-install-actions">
          <a className="btn" href={APK_URL} target="_blank" rel="noreferrer" download="nego-android.apk">
            Download Android app <span aria-hidden>↓</span>
          </a>
          {promptEvent ? (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => void installWebApp()}>
              {busy ? "Opening installer…" : "Install web app"}
            </button>
          ) : null}
        </div>
        <small>Latest Android release · APK download from GitHub Releases</small>
        <details className="install-instructions">
          <summary>How to install the APK</summary>
          <ol>
            <li>Download the APK on your Android phone.</li>
            <li>Open it and allow installation from this source if Android asks.</li>
            <li>Install nego, then disable that source permission again.</li>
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
