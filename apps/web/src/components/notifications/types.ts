import type { IconName } from "../Icon";
import type { HapticPattern } from "../motion";

export type NotificationChannel = "push" | "socket" | "inapp" | "banner";
export type NotificationPriority = "critical" | "informational";
export type NotificationCategory =
  | "order"
  | "bid"
  | "tracking"
  | "payment"
  | "chat"
  | "support"
  | "kyc"
  | "payout"
  | "system";

export interface Notification {
  id: string;
  /** Socket event or synthetic key, e.g. "order.delivered" */
  templateKey: string;
  category: NotificationCategory;
  title: string;
  body: string;
  icon: IconName;
  priority: NotificationPriority;
  deepLink: string | null;
  read: boolean;
  createdAt: string;
  /** Monotonic per-session event id for reconnect replay/dedupe */
  eventId?: string;
}

export interface RenderedTemplate {
  title: string;
  body: string;
  icon: IconName;
  priority: NotificationPriority;
  category: NotificationCategory;
  deepLink: string | null;
  haptic?: HapticPattern;
}

/** Maps a realtime socket event to a rendered notification. */
export type TemplateFn = (params: Record<string, unknown>) => RenderedTemplate;

export interface NotificationPreferences {
  orderPush: boolean;
  promoPush: boolean;
  bidPush: boolean;
  trackingPush: boolean;
  payoutPush: boolean;
  inApp: boolean;
  quietHours: boolean;
  sound: boolean;
  haptic: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  orderPush: true,
  promoPush: false,
  bidPush: true,
  trackingPush: true,
  payoutPush: true,
  inApp: true,
  quietHours: true,
  sound: true,
  haptic: true,
};
