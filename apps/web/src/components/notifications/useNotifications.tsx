import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { getSocket } from "../../lib/socket";
import { haptic } from "../motion";
import { LISTENED_EVENTS, renderTemplate } from "./templates";
import { DEFAULT_PREFERENCES, type Notification, type NotificationPreferences } from "./types";

const STORAGE_KEY = "nego:notifications";
const PREFS_KEY = "nego:notification-prefs";
const LAST_EVENT_KEY = "nego:lastEventId";
const MAX_STORED = 100;

/** Quiet hours (server-enforced too): 22:00–08:00 local. Critical always passes. */
export function inQuietHours(date = new Date()): boolean {
  const hour = date.getHours();
  return hour >= 22 || hour < 8;
}

interface ToastItem {
  id: string;
  title: string;
  body: string;
  icon: Notification["icon"];
  priority: Notification["priority"];
  deepLink: string | null;
}

interface NotificationsState {
  notifications: Notification[];
  unreadCount: number;
  preferences: NotificationPreferences;
  toasts: ToastItem[];
  banner: ToastItem | null;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clearAll: () => void;
  dismissToast: (id: string) => void;
  dismissBanner: () => void;
  setPreference: (key: keyof NotificationPreferences, value: boolean) => void;
  /** Missed-critical counter for the re-engagement banner (task 2.5.6). */
  missedCritical: number;
}

const NotificationsContext = createContext<NotificationsState | null>(null);

function loadStored(userId: string): Notification[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY}:${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Notification[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStored(userId: string, items: Notification[]): void {
  try {
    localStorage.setItem(`${STORAGE_KEY}:${userId}`, JSON.stringify(items.slice(0, MAX_STORED)));
  } catch {
    // storage full or unavailable — notifications stay in memory
  }
}

function loadPrefs(): NotificationPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<NotificationPreferences>) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { token, user } = useAuth();
  const userId = user?.id ?? "anon";
  const [notifications, setNotifications] = useState<Notification[]>(() => loadStored(userId));
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [banner, setBanner] = useState<ToastItem | null>(null);
  const [preferences, setPreferences] = useState<NotificationPreferences>(loadPrefs);
  const [missedCritical, setMissedCritical] = useState(0);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const seenRef = useRef<Set<string>>(new Set());

  // Persist + reset when the account changes.
  useEffect(() => {
    setNotifications(loadStored(userId));
    seenRef.current = new Set();
    setToasts([]);
    setBanner(null);
  }, [userId]);

  useEffect(() => {
    saveStored(userId, notifications);
  }, [notifications, userId]);

  // Load server preferences once signed in; local copy stays authoritative offline.
  useEffect(() => {
    if (!token) return;
    api<Partial<NotificationPreferences>>("/notifications/preferences", { token })
      .then((server) => {
        const merged = { ...DEFAULT_PREFERENCES, ...server };
        setPreferences(merged);
        localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
      })
      .catch(() => undefined);
  }, [token]);

  const pushToast = useCallback((item: ToastItem, critical: boolean) => {
    setToasts((current) => [...current.slice(-2), item]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((entry) => entry.id !== item.id));
    }, critical ? 8000 : 4000);
    if (critical) setBanner(item);
  }, []);

  // Realtime listener: every known gateway event becomes a notification.
  useEffect(() => {
    if (!token || !user) return;
    let cancelled = false;
    let removeListeners: (() => void) | undefined;
    void getSocket(token).then((socket) => {
      if (cancelled) return;

    const onEvent = (event: string) => (params: Record<string, unknown>) => {
      const rendered = renderTemplate(event, params ?? {});
      const eventId =
        typeof params?.eventId === "string"
          ? params.eventId
          : `${event}:${JSON.stringify(params ?? {})}`;
      // Dedupe by id so a replayed event after reconnect never double-toasts.
      if (seenRef.current.has(eventId)) return;
      seenRef.current.add(eventId);
      const storedEventId = localStorage.getItem(LAST_EVENT_KEY);
      if (storedEventId) localStorage.setItem(LAST_EVENT_KEY, eventId);

      const item: Notification = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        templateKey: event,
        category: rendered.category,
        title: rendered.title,
        body: rendered.body,
        icon: rendered.icon,
        priority: rendered.priority,
        deepLink: rendered.deepLink,
        read: false,
        createdAt: new Date().toISOString(),
        eventId,
      };
      setNotifications((current) => [item, ...current].slice(0, MAX_STORED));

      const prefs = prefsRef.current;
      const critical = rendered.priority === "critical";
      if (prefs.inApp) {
        pushToast({ id: item.id, title: rendered.title, body: rendered.body, icon: rendered.icon, priority: rendered.priority, deepLink: rendered.deepLink }, critical);
      }
      if (rendered.haptic && prefs.haptic) void haptic(rendered.haptic);
      // Quiet hours gate non-critical OS-level notifications; critical always passes.
      if (critical || !prefs.quietHours || !inQuietHours()) {
        if (critical && "Notification" in window && Notification.permission === "granted" && document.hidden) {
          try {
            new Notification(rendered.title, { body: rendered.body });
          } catch {
            setMissedCritical((count) => count + 1);
          }
        }
      } else if (!critical) {
        // suppressed by quiet hours — counted only for critical re-engagement
      }
    };

    const listeners = LISTENED_EVENTS.map((event) => {
      const handler = onEvent(event);
      socket.on(event, handler);
      return [event, handler] as const;
    });

    // Reconnect replay (task 2.5.7): send lastEventId on (re)connect; the server
    // may replay missed events, and dedupe above prevents double delivery.
    const onConnect = () => {
      const lastEventId = localStorage.getItem(LAST_EVENT_KEY);
      if (lastEventId) socket.emit("sync", { lastEventId });
    };
    socket.on("connect", onConnect);

    removeListeners = () => {
      for (const [event, handler] of listeners) socket.off(event, handler);
      socket.off("connect", onConnect);
    };
    }).catch(() => undefined);

    return () => {
      cancelled = true;
      removeListeners?.();
    };
  }, [token, user, pushToast]);

  const markRead = useCallback((id: string) => {
    setNotifications((current) => current.map((item) => (item.id === id ? { ...item, read: true } : item)));
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((current) => current.map((item) => ({ ...item, read: true })));
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const dismissBanner = useCallback(() => {
    setBanner(null);
  }, []);

  const setPreference = useCallback(
    (key: keyof NotificationPreferences, value: boolean) => {
      setPreferences((current) => {
        const next = { ...current, [key]: value };
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
        if (token) {
          api("/notifications/preferences", { token, method: "PATCH", body: { [key]: value } }).catch(() => undefined);
        }
        return next;
      });
    },
    [token],
  );

  const unreadCount = useMemo(() => notifications.filter((item) => !item.read).length, [notifications]);

  const value = useMemo<NotificationsState>(
    () => ({
      notifications,
      unreadCount,
      preferences,
      toasts,
      banner,
      markRead,
      markAllRead,
      clearAll,
      dismissToast,
      dismissBanner,
      setPreference,
      missedCritical,
    }),
    [notifications, unreadCount, preferences, toasts, banner, markRead, markAllRead, clearAll, dismissToast, dismissBanner, setPreference, missedCritical],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsState {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("useNotifications must be used inside NotificationsProvider");
  return context;
}
