import { Injectable, Logger } from "@nestjs/common";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Push tokens + dispatch. With EXPO_ACCESS_TOKEN set, messages go to the Expo
 * push API; otherwise they are logged (dev/staging) so the flow is still
 * observable end to end.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly db: Db,
    private readonly config: AppConfig,
  ) {}

  async register(userId: string, token: string, platform: "ANDROID" | "IOS" | "WEB") {
    await this.db.query(
      `INSERT INTO push_tokens (user_id, token, platform, last_seen_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (token) DO UPDATE SET user_id = $1, platform = $3, last_seen_at = now()`,
      [userId, token, platform],
    );
    return { registered: true };
  }

  async unregister(userId: string, token: string) {
    await this.db.query("DELETE FROM push_tokens WHERE user_id = $1 AND token = $2", [userId, token]);
    return { registered: false };
  }

  async tokensFor(userId: string): Promise<string[]> {
    const rows = await this.db.query<{ token: string }>(
      "SELECT token FROM push_tokens WHERE user_id = $1",
      [userId],
    );
    return rows.map((row) => row.token);
  }

  async notifyUser(userId: string, payload: PushPayload): Promise<void> {
    const tokens = await this.tokensFor(userId);
    if (tokens.length === 0) return;
    await this.dispatch(tokens, payload);
  }

  async notifyUsers(userIds: string[], payload: PushPayload): Promise<void> {
    for (const userId of userIds) await this.notifyUser(userId, payload);
  }

  private async dispatch(tokens: string[], payload: PushPayload): Promise<void> {
    if (!this.config.expoAccessToken) {
      this.logger.log(`push (dev) → ${tokens.length} device(s): ${payload.title} — ${payload.body}`);
      return;
    }
    const messages = tokens.map((token) => ({
      to: token,
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
      sound: "default",
    }));
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.config.expoAccessToken}`,
      },
      body: JSON.stringify(messages),
    });
    if (!response.ok) {
      this.logger.error(`Expo push failed: ${response.status} ${(await response.text().catch(() => "")).slice(0, 200)}`);
    }
  }
}
