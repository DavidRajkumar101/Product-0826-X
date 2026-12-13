import { describe, expect, it } from "vitest";
import {
  clampTip,
  computeCouponDiscount,
  isSchedulableTime,
  MAX_TIP_PAISE,
  slotHasCapacity,
  walletCoverage,
} from "../src";

describe("wave 3 — coupons", () => {
  it("PERCENT discounts in bps with floor and cap", () => {
    const coupon = { kind: "PERCENT" as const, value: 1500, minOrderPaise: 10_000, maxDiscountPaise: 5_000 };
    expect(computeCouponDiscount(coupon, 20_000)).toBe(3_000);
    expect(computeCouponDiscount(coupon, 100_000)).toBe(5_000); // capped
    expect(computeCouponDiscount(coupon, 10_000)).toBe(1_500); // exactly at minimum
  });

  it("FLAT discounts in paise and never exceed the basket", () => {
    const coupon = { kind: "FLAT" as const, value: 2_500, minOrderPaise: 0, maxDiscountPaise: null };
    expect(computeCouponDiscount(coupon, 10_000)).toBe(2_500);
    expect(computeCouponDiscount(coupon, 1_000)).toBe(1_000);
  });

  it("rejects baskets below the minimum", () => {
    const coupon = { kind: "FLAT" as const, value: 500, minOrderPaise: 5_000, maxDiscountPaise: null };
    expect(() => computeCouponDiscount(coupon, 4_999)).toThrow();
  });
});

describe("wave 3 — scheduled orders", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");

  it("accepts times between 30 minutes and 7 days ahead", () => {
    expect(isSchedulableTime(new Date(now + 31 * 60_000).toISOString(), now)).toBe(true);
    expect(isSchedulableTime(new Date(now + 7 * 86_400_000).toISOString(), now)).toBe(true);
  });

  it("rejects too-soon, too-far and malformed times", () => {
    expect(isSchedulableTime(new Date(now + 10 * 60_000).toISOString(), now)).toBe(false);
    expect(isSchedulableTime(new Date(now + 8 * 86_400_000).toISOString(), now)).toBe(false);
    expect(isSchedulableTime("not-a-date", now)).toBe(false);
  });
});

describe("wave 3 — tips", () => {
  it("clamps to [0, MAX_TIP_PAISE] and floors", () => {
    expect(clampTip(undefined)).toBe(0);
    expect(clampTip(-50)).toBe(0);
    expect(clampTip(499.9)).toBe(499);
    expect(clampTip(MAX_TIP_PAISE + 1)).toBe(MAX_TIP_PAISE);
    expect(clampTip(2_500)).toBe(2_500);
  });
});

describe("wave 3 — slots and wallet coverage", () => {
  it("slot capacity is checked against today's usage", () => {
    expect(slotHasCapacity(0, 3)).toBe(true);
    expect(slotHasCapacity(3, 3)).toBe(false);
  });

  it("wallet coverage never exceeds request, balance or payable amount", () => {
    expect(walletCoverage(5_000, 10_000, 8_000)).toBe(5_000);
    expect(walletCoverage(9_000, 4_000, 8_000)).toBe(4_000);
    expect(walletCoverage(9_000, 10_000, 3_000)).toBe(3_000);
    expect(walletCoverage(undefined, 10_000, 8_000)).toBe(0);
  });
});
