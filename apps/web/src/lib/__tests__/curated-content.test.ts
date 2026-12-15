import { describe, expect, it } from "vitest";
import { categoryArt, isBreakfast, isUnder50, shopTone } from "../curated-content";

describe("categoryArt", () => {
  it.each([
    ["Fruits & Vegetables", "/products/tomato-nattu.jpg"],
    ["Dairy, Bread & Eggs", "/products/amul-taaza-toned-milk.jpg"],
    ["Atta, Rice, Oil & Dals", "/products/aashirvaad-whole-wheat-atta.jpg"],
    ["Snacks & Munchies", "/products/britannia-dark-fantasy.jpg"],
    ["Tea, Coffee & Beverages", "/products/tata-tea-gold.jpg"],
    ["Household & Cleaning", "/products/dettol-original-soap.jpg"],
  ])("maps %s to an existing product asset", (name, expected) => {
    expect(categoryArt(name)).toBe(expected);
  });

  it("keeps the visual fallback for unknown categories", () => {
    expect(categoryArt("Something new")).toBeNull();
  });
});

describe("isBreakfast", () => {
  it.each(["Farm Eggs", "Milk Bread", "Nescafe Classic", "Tata Tea Gold", "Amul Butter", "Curd", "Paneer", "Banana Robusta"])(
    "includes %s",
    (name) => expect(isBreakfast({ name })).toBe(true),
  );

  it.each(["Aashirvaad Whole Wheat Atta", "Onion", "Toor Dal", "Surf Excel Easy Wash"])(
    "excludes %s",
    (name) => expect(isBreakfast({ name })).toBe(false),
  );
});

describe("isUnder50", () => {
  it("excludes missing, negative and ₹50-or-higher prices", () => {
    expect(isUnder50({ best_price_paise: null })).toBe(false);
    expect(isUnder50({ best_price_paise: -1 })).toBe(false);
    expect(isUnder50({ best_price_paise: 5000 })).toBe(false);
    expect(isUnder50({ best_price_paise: 5001 })).toBe(false);
  });

  it("includes free and below-₹50 prices", () => {
    expect(isUnder50({ best_price_paise: 0 })).toBe(true);
    expect(isUnder50({ best_price_paise: 4999 })).toBe(true);
  });
});

describe("shopTone", () => {
  it("is deterministic and always returns a supported tone", () => {
    for (const id of ["sri-balaji", "pazhamudhir", "annapoorna", "a", "b", "c"]) {
      expect(shopTone(id)).toBe(shopTone(id));
      expect(shopTone(id)).toBeGreaterThanOrEqual(0);
      expect(shopTone(id)).toBeLessThanOrEqual(5);
    }
  });
});
