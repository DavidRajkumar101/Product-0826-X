import { describe, expect, it } from "vitest";
import { compareShopCosts, computeLandedCost, type ShopCostComparison } from "../src/index";

describe("landed cost", () => {
  it("sums items, fees and tax, then subtracts the discount", () => {
    const breakdown = computeLandedCost({
      items: [
        { unitPricePaise: 450, quantity: 12 }, // 12 eggs at Rs 4.50
        { unitPricePaise: 6500, quantity: 1 },
      ],
      deliveryFeePaise: 2000,
      platformFeePaise: 300,
      taxBps: 500,
      discountPaise: 1000,
    });

    expect(breakdown.itemsTotalPaise).toBe(11900);
    expect(breakdown.itemCount).toBe(13);
    expect(breakdown.taxPaise).toBe(595);
    expect(breakdown.totalPaise).toBe(11900 + 2000 + 300 + 595 - 1000);
  });

  it("never returns a negative total", () => {
    const breakdown = computeLandedCost({
      items: [{ unitPricePaise: 1000, quantity: 1 }],
      discountPaise: 5000,
    });
    expect(breakdown.totalPaise).toBe(0);
  });

  it("rejects nonsense inputs", () => {
    expect(() => computeLandedCost({ items: [] })).not.toThrow();
    expect(() =>
      computeLandedCost({ items: [{ unitPricePaise: 100, quantity: 0 }] }),
    ).toThrow(/quantity/);
    expect(() =>
      computeLandedCost({ items: [{ unitPricePaise: 100, quantity: 1.5 }] }),
    ).toThrow(/quantity/);
    expect(() =>
      computeLandedCost({ items: [{ unitPricePaise: 0, quantity: 1 }] }),
    ).toThrow(/positive/);
    expect(() => computeLandedCost({ items: [], discountPaise: -1 })).toThrow(/negative/);
  });

  it("ranks shops by what the customer actually pays", () => {
    // Shop A: cheaper items, expensive delivery. Shop B: dearer items, cheap delivery.
    const shopA: ShopCostComparison = {
      shopId: "A",
      ...computeLandedCost({
        items: [{ unitPricePaise: 10000, quantity: 1 }],
        deliveryFeePaise: 5000,
      }),
    };
    const shopB: ShopCostComparison = {
      shopId: "B",
      ...computeLandedCost({
        items: [{ unitPricePaise: 12000, quantity: 1 }],
        deliveryFeePaise: 1000,
      }),
    };

    expect(shopA.itemsTotalPaise).toBeLessThan(shopB.itemsTotalPaise);
    expect(shopA.totalPaise).toBeGreaterThan(shopB.totalPaise);

    const ordered = compareShopCosts([shopA, shopB]);
    expect(ordered.map((offer) => offer.shopId)).toEqual(["B", "A"]);
  });
});
