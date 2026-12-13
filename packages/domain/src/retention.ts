/**
 * Wave 3 retention rules: coupons, scheduling windows, tips, delivery slots.
 * Pure functions — the API calls these inside transactions so clients can
 * never smuggle their own arithmetic past the server.
 */
import { assertPaise } from "./money";

export type CouponKind = "PERCENT" | "FLAT";

export interface CouponRule {
  kind: CouponKind;
  /** bps for PERCENT (10000 = 100%), paise for FLAT */
  value: number;
  minOrderPaise: number;
  maxDiscountPaise: number | null;
}

/** Discount in paise for a coupon against an items total. Never exceeds the basket. */
export function computeCouponDiscount(coupon: CouponRule, itemsTotalPaise: number): number {
  assertPaise(itemsTotalPaise, "itemsTotalPaise");
  if (itemsTotalPaise < 0) throw new Error("items total cannot be negative");
  if (itemsTotalPaise < coupon.minOrderPaise) {
    throw new Error(`coupon needs a minimum basket of ${coupon.minOrderPaise} paise`);
  }
  let discount = coupon.kind === "PERCENT"
    ? Math.floor((itemsTotalPaise * coupon.value) / 10_000)
    : coupon.value;
  if (coupon.maxDiscountPaise !== null) discount = Math.min(discount, coupon.maxDiscountPaise);
  return Math.min(discount, itemsTotalPaise);
}

export const SCHEDULE_MIN_AHEAD_MS = 30 * 60_000;
export const SCHEDULE_MAX_AHEAD_MS = 7 * 86_400_000;

/** A scheduled delivery time must sit in [now + 30min, now + 7d]. */
export function isSchedulableTime(iso: string, now = Date.now()): boolean {
  const when = new Date(iso).getTime();
  if (Number.isNaN(when)) return false;
  return when >= now + SCHEDULE_MIN_AHEAD_MS && when <= now + SCHEDULE_MAX_AHEAD_MS;
}

export const MAX_TIP_PAISE = 100_000;

/** Tips are clamped to [0, MAX_TIP_PAISE] and floored to whole paise. */
export function clampTip(tipPaise: number | undefined, maxPaise = MAX_TIP_PAISE): number {
  if (tipPaise === undefined || !Number.isFinite(tipPaise)) return 0;
  return Math.min(Math.max(Math.floor(tipPaise), 0), maxPaise);
}

/** Whether one more order fits a slot today. */
export function slotHasCapacity(usedToday: number, capacity: number): boolean {
  return usedToday < capacity;
}

/** Wallet coverage: how much of the payable amount the wallet may take. */
export function walletCoverage(requestedPaise: number | undefined, balancePaise: number, payablePaise: number): number {
  assertPaise(balancePaise, "balancePaise");
  const requested = requestedPaise === undefined || !Number.isFinite(requestedPaise)
    ? 0
    : Math.max(Math.floor(requestedPaise), 0);
  return Math.min(requested, balancePaise, Math.max(payablePaise, 0));
}
