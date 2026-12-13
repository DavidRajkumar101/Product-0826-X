/**
 * Web push registration (wave 4). Fully config-gated: without
 * VITE_VAPID_PUBLIC_KEY at build time this is a no-op, so dev and current
 * production builds never prompt for notification permission.
 *
 * The subscription endpoint is registered as the device token
 * (POST /push/tokens, platform WEB). Server-side web-push delivery needs the
 * matching VAPID private key on the API (see docs/STABLE_API_DOMAIN.md).
 */
import { api } from "./api";

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = base64.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

let attempted = false;

export function pushEnabled(): boolean {
  return Boolean(VAPID_PUBLIC_KEY) && "serviceWorker" in navigator && "PushManager" in window;
}

/** Called once per session after login. Safe to call repeatedly. */
export async function registerWebPushToken(token: string): Promise<void> {
  if (attempted || !pushEnabled() || !VAPID_PUBLIC_KEY) return;
  attempted = true;
  try {
    if (Notification.permission === "default") {
      const decision = await Notification.requestPermission();
      if (decision !== "granted") return;
    } else if (Notification.permission !== "granted") {
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    await api("/push/tokens", {
      token,
      method: "POST",
      body: { token: subscription.endpoint, platform: "WEB" },
    });
  } catch {
    // Push is best-effort; realtime socket events remain the primary channel.
  }
}
