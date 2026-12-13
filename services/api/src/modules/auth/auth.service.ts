import { Injectable, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AppConfig } from "../../config/app-config";
import { hashSecret, randomToken, sha256, verifySecret, generateOtp } from "../../common/crypto";
import { AppError } from "../../common/errors";
import type { AuthUser, Role } from "../../common/auth";
import { Db } from "../../db/db.service";
import { SmsService } from "./sms.service";

interface UserRow {
  id: string;
  phone: string;
  email: string | null;
  role: Role;
  status: string;
  referral_code: string | null;
  referred_by: string | null;
  created_at: Date;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly db: Db,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
    private readonly sms: SmsService,
  ) {}

  normalizePhone(input: string): string {
    const digits = input.replace(/\D/g, "");
    const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
    if (!/^[6-9]\d{9}$/.test(local)) {
      throw AppError.badRequest("invalid_phone", "Enter a valid 10-digit Indian mobile number");
    }
    return `+91${local}`;
  }

  async requestOtp(rawPhone: string, role: Role) {
    if (role === "ADMIN" && !this.config.otpDevMode) {
      throw AppError.forbidden("admin_otp_disabled", "Admin accounts are provisioned internally");
    }
    const phone = this.normalizePhone(rawPhone);

    const existing = await this.db.one<{ role: Role }>("SELECT role FROM users WHERE phone = $1", [
      phone,
    ]);
    if (existing && existing.role !== role) {
      throw AppError.conflict(
        "role_mismatch",
        `This number is registered as ${existing.role}. Sign in with that role instead.`,
      );
    }

    const recent = await this.db.one<{ count: string }>(
      "SELECT count(*)::text AS count FROM otp_requests WHERE phone = $1 AND created_at > now() - interval '10 minutes'",
      [phone],
    );
    if (Number(recent?.count ?? 0) >= 6) {
      throw AppError.tooManyRequests("otp_rate_limited", "Too many codes requested, try again later");
    }

    const code = this.config.otpDevMode && !this.sms.configured ? this.config.otpDevCode : generateOtp();

    // If a gateway is configured, deliver first so a failed dispatch cannot
    // leave an unusable OTP request behind. Unconfigured environments retain
    // the existing dev-mode behavior.
    await this.sms.sendOtp(phone, code);

    const expiresAt = new Date(Date.now() + this.config.otpTtlSeconds * 1000);
    const row = await this.db.one<{ id: string; expires_at: Date }>(
      `INSERT INTO otp_requests (phone, role, code_hash, expires_at)
       VALUES ($1, $2, $3, $4) RETURNING id, expires_at`,
      [phone, role, hashSecret(code), expiresAt],
    );

    return {
      requestId: row!.id,
      phone,
      expiresAt: row!.expires_at.toISOString(),
      ...(this.config.otpDevMode && !this.sms.configured ? { devCode: code } : {}),
    };
  }

  async verifyOtp(requestId: string, code: string, referralCode?: string) {
    // Audit fix A3: consume the OTP with a single atomic compare-and-swap —
    // concurrent verifies cannot both succeed, and the attempt counter can
    // never exceed the max. The hash check happens on the locked row inside
    // the tx so a wrong code only increments attempts once.
    const consumed = await this.db.tx(async (client) => {
      const locked = await client.query<{
        id: string;
        phone: string;
        role: Role;
        code_hash: string;
        attempts: number;
        expires_at: Date;
        consumed_at: Date | null;
      }>("SELECT * FROM otp_requests WHERE id = $1 FOR UPDATE", [requestId]);
      const otp = locked.rows[0];

      if (!otp) throw AppError.badRequest("otp_not_found", "This code request no longer exists");
      if (otp.consumed_at) throw AppError.badRequest("otp_used", "This code was already used");
      if (otp.expires_at.getTime() < Date.now()) {
        throw AppError.badRequest("otp_expired", "This code has expired, request a new one");
      }
      if (otp.attempts >= this.config.otpMaxAttempts) {
        throw AppError.tooManyRequests("otp_attempts_exceeded", "Too many wrong attempts");
      }
      if (!verifySecret(code, otp.code_hash)) {
        await client.query(
          "UPDATE otp_requests SET attempts = attempts + 1 WHERE id = $1 AND attempts < $2",
          [otp.id, this.config.otpMaxAttempts],
        );
        throw AppError.badRequest("otp_invalid", "Incorrect code");
      }

      const updated = await client.query(
        `UPDATE otp_requests SET consumed_at = now()
          WHERE id = $1 AND consumed_at IS NULL RETURNING id`,
        [otp.id],
      );
      if (updated.rowCount === 0) throw AppError.badRequest("otp_used", "This code was already used");
      return otp;
    });
    const otp = consumed;

    const user = await this.db.one<UserRow>(
      `INSERT INTO users (phone, role, referral_code) VALUES ($1, $2, $3)
       ON CONFLICT (phone) DO UPDATE SET updated_at = now()
       RETURNING id, phone, email, role, status, referral_code, referred_by, created_at`,
      [otp.phone, otp.role, randomToken(8).toUpperCase()],
    );
    if (user!.status !== "ACTIVE") {
      throw AppError.forbidden("account_blocked", "This account is not active");
    }

    // Referral bonus: applied once, only for brand-new accounts.
    if (referralCode && !user!.referred_by) {
      const isNew = await this.db.one<{ fresh: boolean }>(
        "SELECT created_at > now() - interval '2 minutes' AS fresh FROM users WHERE id = $1",
        [user!.id],
      );
      if (isNew?.fresh) {
        const code = referralCode.trim().toUpperCase();
        const referrer = await this.db.one<{ id: string }>(
          "SELECT id FROM users WHERE referral_code = $1 AND id <> $2",
          [code, user!.id],
        );
        if (referrer) {
          await this.db.tx(async (client) => {
            const claimed = await client.query(
              "UPDATE users SET referred_by = $2 WHERE id = $1 AND referred_by IS NULL RETURNING id",
              [user!.id, referrer.id],
            );
            if ((claimed.rowCount ?? 0) === 0) return;
            const bonus = this.config.referralBonusPaise;
            for (const [target, reason] of [
              [user!.id, "REFERRAL_SIGNUP_BONUS"],
              [referrer.id, "REFERRAL_REFERRER_BONUS"],
            ] as const) {
              await client.query(
                `INSERT INTO wallets (user_id, balance_paise) VALUES ($1, $2)
                 ON CONFLICT (user_id) DO UPDATE SET balance_paise = wallets.balance_paise + $2, updated_at = now()`,
                [target, bonus],
              );
              await client.query(
                `INSERT INTO wallet_transactions (user_id, type, amount_paise, reason)
                 VALUES ($1, 'CREDIT', $2, $3)`,
                [target, bonus, reason],
              );
            }
          });
        }
      }
    }

    if (otp.role === "CUSTOMER") {
      await this.db.query(
        "INSERT INTO customer_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
        [user!.id],
      );
    }
    if (otp.role === "RIDER") {
      await this.db.query(
        "INSERT INTO rider_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
        [user!.id],
      );
    }
    if (otp.role === "MERCHANT") {
      await this.db.query(
        "INSERT INTO merchant_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
        [user!.id],
      );
    }

    const tokens = await this.issueTokens({ id: user!.id, phone: user!.phone, role: user!.role });
    return { ...tokens, user: this.publicUser(user!) };
  }

  async issueTokens(user: AuthUser): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, phone: user.phone, role: user.role, typ: "access" },
      { expiresIn: this.config.accessTtlSeconds },
    );
    const refreshToken = randomToken(48);
    const expiresAt = new Date(Date.now() + this.config.refreshTtlDays * 86_400_000);
    await this.db.query(
      "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [user.id, sha256(refreshToken), expiresAt],
    );
    return { accessToken, refreshToken, expiresIn: this.config.accessTtlSeconds };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const row = await this.db.one<{ id: string; user_id: string; expires_at: Date; revoked_at: Date | null }>(
      "SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1",
      [sha256(refreshToken)],
    );
    if (!row || row.revoked_at || row.expires_at.getTime() < Date.now()) {
      throw AppError.unauthorized("refresh_invalid", "Session expired, sign in again");
    }
    await this.db.query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1", [row.id]);
    const user = await this.db.one<{ id: string; phone: string; role: Role }>(
      "SELECT id, phone, role FROM users WHERE id = $1",
      [row.user_id],
    );
    if (!user) throw AppError.unauthorized("refresh_invalid", "Account no longer exists");
    return this.issueTokens({ id: user.id, phone: user.phone, role: user.role });
  }

  async logout(refreshToken: string): Promise<{ ok: true }> {
    await this.db.query(
      "UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
      [sha256(refreshToken)],
    );
    return { ok: true };
  }

  async me(userId: string) {
    const user = await this.db.one<UserRow>(
      "SELECT id, phone, email, role, status, referral_code, referred_by, created_at FROM users WHERE id = $1",
      [userId],
    );
    if (!user) throw AppError.notFound("user_not_found", "User not found");
    const profiles: Record<string, unknown> = {};
    if (user.role === "CUSTOMER") {
      profiles.customer = await this.db.one(
        "SELECT display_name, (photo_data IS NOT NULL) AS has_photo FROM customer_profiles WHERE user_id = $1",
        [userId],
      );
      profiles.addresses = await this.db.query(
        "SELECT * FROM addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at",
        [userId],
      );
    }
    if (user.role === "MERCHANT") {
      profiles.shops = await this.db.query(
        "SELECT id, name, slug, status, is_open, area FROM shops WHERE owner_user_id = $1 ORDER BY created_at",
        [userId],
      );
    }
    if (user.role === "RIDER") {
      profiles.rider = await this.db.one("SELECT * FROM rider_profiles WHERE user_id = $1", [userId]);
    }
    return { ...this.publicUser(user), ...profiles };
  }

  private publicUser(user: UserRow) {
    return {
      id: user.id,
      phone: user.phone,
      email: user.email,
      role: user.role,
      status: user.status,
      referralCode: user.referral_code,
    };
  }
}
