import { Injectable } from "@nestjs/common";
import { Db } from "../../db/db.service";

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

const KNOWN_KEYS = new Set<string>(Object.keys(DEFAULT_PREFERENCES));

@Injectable()
export class NotificationsService {
  constructor(private readonly db: Db) {}

  async get(userId: string): Promise<NotificationPreferences> {
    const row = await this.db.one<{ prefs: Record<string, unknown> }>(
      "SELECT prefs FROM notification_preferences WHERE user_id = $1",
      [userId],
    );
    return this.merge(row?.prefs ?? {});
  }

  async update(userId: string, patch: Record<string, unknown>): Promise<NotificationPreferences> {
    const clean: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (KNOWN_KEYS.has(key) && typeof value === "boolean") clean[key] = value;
    }
    const row = await this.db.one<{ prefs: Record<string, unknown> }>(
      `INSERT INTO notification_preferences (user_id, prefs, updated_at)
       VALUES ($1, $2::jsonb, now())
       ON CONFLICT (user_id) DO UPDATE
         SET prefs = notification_preferences.prefs || $2::jsonb,
             updated_at = now()
       RETURNING prefs`,
      [userId, JSON.stringify(clean)],
    );
    return this.merge(row?.prefs ?? {});
  }

  private merge(stored: Record<string, unknown>): NotificationPreferences {
    const merged = { ...DEFAULT_PREFERENCES };
    for (const key of Object.keys(merged) as (keyof NotificationPreferences)[]) {
      if (typeof stored[key] === "boolean") merged[key] = stored[key] as boolean;
    }
    return merged;
  }
}
