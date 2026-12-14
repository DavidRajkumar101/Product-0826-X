import { Icon } from "../Icon";
import { useNotifications } from "./useNotifications";
import type { NotificationPreferences } from "./types";

const ROLE_TOGGLES: Record<string, Array<{ key: keyof NotificationPreferences; label: string; hint: string }>> = {
  CUSTOMER: [
    { key: "orderPush", label: "Order updates", hint: "Confirmed, picked up, delivered" },
    { key: "bidPush", label: "Offers on your price requests", hint: "When shops respond" },
    { key: "trackingPush", label: "Live tracking", hint: "Rider location and ETA" },
    { key: "promoPush", label: "Promotions", hint: "Offers and neighbourhood deals" },
  ],
  MERCHANT: [
    { key: "orderPush", label: "New orders", hint: "Fixed-price and accepted bids" },
    { key: "bidPush", label: "Price requests", hint: "New customer bids near your shop" },
    { key: "trackingPush", label: "Delivery updates", hint: "Rider pickup and delivery" },
  ],
  RIDER: [
    { key: "orderPush", label: "Run offers", hint: "New delivery jobs" },
    { key: "payoutPush", label: "Payouts", hint: "When a payout is posted" },
  ],
  ADMIN: [
    { key: "orderPush", label: "Support tickets", hint: "New and updated tickets" },
    { key: "promoPush", label: "System alerts", hint: "Platform-level events" },
  ],
};

const GLOBAL_TOGGLES: Array<{ key: keyof NotificationPreferences; label: string; hint: string }> = [
  { key: "inApp", label: "In-app toasts", hint: "Show updates inside the app" },
  { key: "quietHours", label: "Quiet hours (10 PM – 8 AM)", hint: "Only critical alerts at night" },
  { key: "sound", label: "Sound", hint: "Play a sound with alerts" },
  { key: "haptic", label: "Haptics", hint: "Vibrate on key actions" },
];

export function NotificationPreferencesPanel({ role }: { role: string }) {
  const { preferences, setPreference } = useNotifications();
  const roleToggles = ROLE_TOGGLES[role] ?? ROLE_TOGGLES.CUSTOMER!;

  return (
    <section className="panel stack notification-prefs" aria-label="Notification preferences">
      <div className="section-head">
        <div>
          <span className="section-eyebrow">ALERTS</span>
          <h2>Notifications</h2>
        </div>
        <Icon name="bell" size={20} />
      </div>
      <div className="pref-group">
        {roleToggles.map((toggle) => (
          <label key={toggle.key} className="pref-row">
            <span>
              <strong>{toggle.label}</strong>
              <small className="muted">{toggle.hint}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label={toggle.label}
              checked={preferences[toggle.key]}
              onChange={(event) => setPreference(toggle.key, event.target.checked)}
            />
          </label>
        ))}
      </div>
      <div className="pref-group">
        {GLOBAL_TOGGLES.map((toggle) => (
          <label key={toggle.key} className="pref-row">
            <span>
              <strong>{toggle.label}</strong>
              <small className="muted">{toggle.hint}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label={toggle.label}
              checked={preferences[toggle.key]}
              onChange={(event) => setPreference(toggle.key, event.target.checked)}
            />
          </label>
        ))}
      </div>
    </section>
  );
}
