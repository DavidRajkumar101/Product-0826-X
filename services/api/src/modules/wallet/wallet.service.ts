import { Injectable } from "@nestjs/common";
import type { PoolClient, QueryResultRow } from "pg";
import { computeCouponDiscount } from "@nego/domain";
import { AppError } from "../../common/errors";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";

async function one<T extends QueryResultRow>(client: PoolClient, sql: string, params: unknown[]): Promise<T | undefined> {
  const result = await client.query<T>(sql, params);
  return result.rows[0];
}

export interface CouponRow {
  code: string;
  kind: "PERCENT" | "FLAT";
  value: number;
  min_order_paise: number;
  max_discount_paise: number | null;
  active: boolean;
  expires_at: Date | null;
  usage_limit: number | null;
  used_count: number;
}

@Injectable()
export class WalletService {
  constructor(
    private readonly db: Db,
    private readonly config: AppConfig,
  ) {}

  /** Credit a wallet; pass a tx client to join an outer transaction. */
  async credit(
    userId: string,
    amountPaise: number,
    reason: string,
    options: { orderId?: string; client?: PoolClient } = {},
  ) {
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw AppError.badRequest("invalid_amount", "amount must be a positive integer of paise");
    }
    const run = async (client: PoolClient) => {
      await client.query(
        `INSERT INTO wallets (user_id, balance_paise) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET balance_paise = wallets.balance_paise + $2, updated_at = now()`,
        [userId, amountPaise],
      );
      await client.query(
        `INSERT INTO wallet_transactions (user_id, type, amount_paise, reason, order_id)
         VALUES ($1, 'CREDIT', $2, $3, $4)`,
        [userId, amountPaise, reason, options.orderId ?? null],
      );
    };
    if (options.client) return run(options.client);
    return this.db.tx(run);
  }

  /** Debit a wallet inside a transaction; fails closed on insufficient balance. */
  async debit(client: PoolClient, userId: string, amountPaise: number, reason: string, orderId: string | null) {
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) return 0;
    const row = await one<{ balance_paise: number }>(
      client,
      `UPDATE wallets SET balance_paise = balance_paise - $2, updated_at = now()
        WHERE user_id = $1 AND balance_paise >= $2 RETURNING balance_paise`,
      [userId, amountPaise],
    );
    if (!row) {
      const wallet = await one<{ balance_paise: number }>(client, "SELECT balance_paise FROM wallets WHERE user_id = $1", [userId]);
      throw AppError.conflict("insufficient_wallet_balance", "Wallet balance too low", {
        balancePaise: wallet?.balance_paise ?? 0,
      });
    }
    await client.query(
      `INSERT INTO wallet_transactions (user_id, type, amount_paise, reason, order_id)
       VALUES ($1, 'DEBIT', $2, $3, $4)`,
      [userId, amountPaise, reason, orderId],
    );
    return amountPaise;
  }

  async balance(userId: string) {
    const wallet = await this.db.one<{ balance_paise: number }>(
      "SELECT balance_paise FROM wallets WHERE user_id = $1",
      [userId],
    );
    const transactions = await this.db.query<{
      id: string; type: string; amount_paise: number; reason: string; order_id: string | null; created_at: Date;
    }>(
      `SELECT id, type, amount_paise, reason, order_id, created_at
         FROM wallet_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [userId],
    );
    return {
      balancePaise: wallet?.balance_paise ?? 0,
      transactions: transactions.map((row) => ({
        id: row.id,
        type: row.type,
        amountPaise: row.amount_paise,
        reason: row.reason,
        orderId: row.order_id,
        createdAt: row.created_at.toISOString(),
      })),
    };
  }

  /** Dev-mode top-up. With Razorpay enabled this must become a real payment. */
  async topup(userId: string, amountPaise: number) {
    if (this.config.razorpayEnabled) {
      throw AppError.conflict("topup_requires_payment", "Wallet top-ups go through a real payment provider in production");
    }
    if (!Number.isInteger(amountPaise) || amountPaise < 100 || amountPaise > 1_000_000) {
      throw AppError.badRequest("invalid_amount", "Top-up must be between ₹1 and ₹10,000");
    }
    await this.credit(userId, amountPaise, "TOPUP");
    return this.balance(userId);
  }

  /** Validate and price a coupon against an items total. Caller holds the tx. */
  async priceCoupon(client: PoolClient, code: string | undefined, itemsTotalPaise: number): Promise<{ discountPaise: number; couponCode: string | null }> {
    if (!code) return { discountPaise: 0, couponCode: null };
    const normalized = code.trim().toUpperCase();
    const coupon = await one<CouponRow>(
      client,
      "SELECT * FROM coupons WHERE code = $1 FOR UPDATE",
      [normalized],
    );
    if (!coupon) throw AppError.notFound("coupon_not_found", "This coupon does not exist");
    if (!coupon.active) throw AppError.conflict("coupon_inactive", "This coupon is not active");
    if (coupon.expires_at && coupon.expires_at.getTime() <= Date.now()) {
      throw AppError.conflict("coupon_expired", "This coupon has expired");
    }
    if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
      throw AppError.conflict("coupon_exhausted", "This coupon has been fully used");
    }
    if (itemsTotalPaise < coupon.min_order_paise) {
      throw AppError.conflict("coupon_min_order", `This coupon needs a ₹${(coupon.min_order_paise / 100).toFixed(0)} minimum basket`);
    }
    let discount: number;
    try {
      discount = computeCouponDiscount(
        {
          kind: coupon.kind,
          value: coupon.value,
          minOrderPaise: coupon.min_order_paise,
          maxDiscountPaise: coupon.max_discount_paise,
        },
        itemsTotalPaise,
      );
    } catch {
      throw AppError.conflict("coupon_min_order", `This coupon needs a ₹${(coupon.min_order_paise / 100).toFixed(0)} minimum basket`);
    }
    await client.query("UPDATE coupons SET used_count = used_count + 1 WHERE code = $1", [normalized]);
    return { discountPaise: discount, couponCode: normalized };
  }

  /** Referral: credit both sides once. Caller holds the tx. */
  async applyReferral(client: PoolClient, newUserId: string, referralCode: string | undefined) {
    if (!referralCode) return { applied: false };
    const code = referralCode.trim().toUpperCase();
    const referrer = await one<{ id: string }>(client, "SELECT id FROM users WHERE referral_code = $1", [code]);
    if (!referrer || referrer.id === newUserId) return { applied: false };
    const updated = await client.query(
      "UPDATE users SET referred_by = $2 WHERE id = $1 AND referred_by IS NULL RETURNING id",
      [newUserId, referrer.id],
    );
    if ((updated.rowCount ?? 0) === 0) return { applied: false };
    const bonus = this.config.referralBonusPaise;
    await this.credit(newUserId, bonus, "REFERRAL_SIGNUP_BONUS", { client });
    await this.credit(referrer.id, bonus, "REFERRAL_REFERRER_BONUS", { client });
    return { applied: true, bonusPaise: bonus };
  }
}

@Injectable()
export class CouponsService {
  constructor(private readonly db: Db) {}

  async list() {
    const rows = await this.db.query<CouponRow>("SELECT * FROM coupons ORDER BY created_at DESC");
    return rows.map((row) => this.present(row));
  }

  async create(input: {
    code: string; kind: "PERCENT" | "FLAT"; value: number;
    minOrderPaise?: number; maxDiscountPaise?: number | null;
    expiresAt?: string | null; usageLimit?: number | null;
  }) {
    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) {
      throw AppError.badRequest("invalid_code", "Coupon code must be 3–20 letters/digits");
    }
    if (!Number.isInteger(input.value) || input.value <= 0) {
      throw AppError.badRequest("invalid_value", "value must be a positive integer (bps for PERCENT, paise for FLAT)");
    }
    if (input.kind === "PERCENT" && input.value > 10_000) {
      throw AppError.badRequest("invalid_value", "PERCENT coupons are capped at 10000 bps (100%)");
    }
    const row = await this.db.one<CouponRow>(
      `INSERT INTO coupons (code, kind, value, min_order_paise, max_discount_paise, expires_at, usage_limit)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (code) DO NOTHING RETURNING *`,
      [
        code, input.kind, input.value, input.minOrderPaise ?? 0,
        input.maxDiscountPaise ?? null,
        input.expiresAt ? new Date(input.expiresAt) : null,
        input.usageLimit ?? null,
      ],
    );
    if (!row) throw AppError.conflict("coupon_exists", "This coupon code already exists");
    return this.present(row);
  }

  async update(code: string, patch: { active?: boolean; expiresAt?: string | null; usageLimit?: number | null }) {
    const row = await this.db.one<CouponRow>(
      `UPDATE coupons SET
         active = COALESCE($2, active),
         expires_at = CASE WHEN $3 = '' THEN NULL ELSE COALESCE($3::timestamptz, expires_at) END,
         usage_limit = COALESCE($4, usage_limit)
       WHERE code = $1 RETURNING *`,
      [code.trim().toUpperCase(), patch.active ?? null, patch.expiresAt ?? null, patch.usageLimit ?? null],
    );
    if (!row) throw AppError.notFound("coupon_not_found", "This coupon does not exist");
    return this.present(row);
  }

  private present(row: CouponRow) {
    return {
      code: row.code,
      kind: row.kind,
      value: row.value,
      minOrderPaise: row.min_order_paise,
      maxDiscountPaise: row.max_discount_paise,
      active: row.active,
      expiresAt: row.expires_at?.toISOString() ?? null,
      usageLimit: row.usage_limit,
      usedCount: row.used_count,
    };
  }
}
