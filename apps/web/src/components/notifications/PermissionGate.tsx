import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { Icon } from "../Icon";
import { haptic } from "../motion";
import { pushEnabled } from "../../lib/push";
import { useAuth } from "../../lib/auth";
import { api } from "../../lib/api";
import { useNotifications } from "./useNotifications";

/* Push plugin is optional (no new deps): loaded dynamically so web builds
 * without the native package still compile, and native builds use it when
 * the Capacitor plugin is installed. */
type PushNotificationsPlugin = {
  requestPermissions: () => Promise<{ receive: string }>;
  register: () => Promise<void>;
  addListener: (event: string, fn: (event: { value: string }) => void) => Promise<{ remove: () => Promise<void> }>;
};

async function loadPushPlugin(): Promise<PushNotificationsPlugin | null> {
  try {
    // Variable specifier + @vite-ignore: the plugin is optional and may not be
    // installed; the import is resolved at runtime only.
    const specifier = "@capacitor/push-notifications";
    const mod = await import(/* @vite-ignore */ specifier);
    return ((mod as { PushNotifications?: PushNotificationsPlugin }).PushNotifications ?? null);
  } catch {
    return null;
  }
}

const ASKED_KEY = "nego:notification-permission-asked";

/**
 * First-launch permission coachmark. Web push is config-gated (VAPID key at
 * build time); on native it uses Capacitor PushNotifications. In-app
 * notifications work regardless, so denial is never a dead end.
 */
export function PermissionGate() {
  const { token } = useAuth();
  const { missedCritical } = useNotifications();
  const [visible, setVisible] = useState(false);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!token) return;
    if (localStorage.getItem(ASKED_KEY)) return;
    if (!pushEnabled() && !Capacitor.isNativePlatform()) {
      // No push channel available (dev build without VAPID): ask once, then rely on in-app.
      localStorage.setItem(ASKED_KEY, "inapp");
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 1200);
    return () => window.clearTimeout(timer);
  }, [token]);

  // Re-engagement: after 3 missed critical notifications, nudge once per day.
  useEffect(() => {
    if (missedCritical < 3) return;
    const dayKey = `nego:reengage:${new Date().toDateString()}`;
    if (localStorage.getItem(dayKey)) return;
    localStorage.setItem(dayKey, "1");
    setDenied(true);
  }, [missedCritical]);

  if (!visible && !denied) return null;

  const ask = async () => {
    void haptic("light");
    localStorage.setItem(ASKED_KEY, "asked");
    setVisible(false);
    try {
      const plugin = await loadPushPlugin();
      if (!plugin) throw new Error("push plugin unavailable");
      const result = await plugin.requestPermissions();
      if (result.receive === "granted") {
        await plugin.register();
        const registration = await plugin.addListener("registration", (event) => {
          if (token) {
            api("/push/tokens", {
              token,
              method: "POST",
              body: { token: event.value, platform: Capacitor.getPlatform() === "ios" ? "IOS" : "ANDROID" },
            }).catch(() => undefined);
          }
        });
        void registration.remove;
      } else {
        setDenied(true);
      }
    } catch {
      // Web without VAPID or unsupported platform — in-app still works.
      setDenied(true);
    }
  };

  const later = () => {
    localStorage.setItem(ASKED_KEY, "later");
    void haptic("selection");
    setVisible(false);
    setDenied(true);
  };

  return (
    <AnimatePresence>
      {(visible || denied) ? (
        <motion.div
          className="permission-gate"
          role="dialog"
          aria-label="Notification permission"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
        >
          <div className="glyph"><Icon name="bell" size={26} /></div>
          {visible ? (
            <>
              <strong>Enable notifications</strong>
              <p className="small">Get delivery codes, offers and rider updates the moment they happen.</p>
              <div className="row">
                <button className="btn" onClick={() => void ask()}>Enable</button>
                <button className="btn secondary" onClick={later}>Not now</button>
              </div>
            </>
          ) : (
            <>
              <strong>You will get updates in-app</strong>
              <p className="small">
                {missedCritical >= 3
                  ? "You missed some critical alerts. "
                  : "Push is off. "}
                Enable them in your OS settings any time.
              </p>
              <div className="row">
                <button className="btn secondary" onClick={() => { setDenied(false); setVisible(false); localStorage.removeItem(ASKED_KEY); }}>
                  Change my mind
                </button>
                <button className="btn" onClick={() => { setDenied(false); localStorage.setItem(ASKED_KEY, "done"); }}>
                  Got it
                </button>
              </div>
            </>
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
