import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { CartProvider, useCart, type CartLine } from "../cart";

function line(id: string, price = 2600, stock = 5): Omit<CartLine, "quantity"> {
  return { shopProductId: id, name: id, unit: "500 ml", packSize: null, pricePaise: price, mrpPaise: price, stockQty: stock };
}

function saved(id: string, price = 2600): CartLine {
  return { ...line(id, price), quantity: 2 };
}

function mount() {
  return renderHook(() => useCart(), { wrapper: CartProvider });
}

describe("saved shop baskets", () => {
  beforeEach(() => localStorage.clear());

  it("migrates the legacy active cart without losing or duplicating it", () => {
    localStorage.setItem("nego.cart", JSON.stringify({ shopId: "a", shopName: "Shop A", lines: [saved("milk")] }));
    const { result } = mount();
    expect(result.current.shopId).toBe("a");
    expect(result.current.count).toBe(2);
    expect(result.current.subtotalPaise).toBe(5200);
    expect(result.current.savedBaskets).toHaveLength(1);
    expect(result.current.savedBaskets[0].lines).toHaveLength(1);
  });

  it("preserves A when adding B and restores A with independent quantities and totals", () => {
    const { result } = mount();
    act(() => result.current.add("a", "Shop A", line("milk"), 2));
    act(() => result.current.add("a", "Shop A", line("bread", 4000), 1));
    act(() => result.current.add("b", "Shop B", line("eggs", 3800), 3));
    expect(result.current.shopId).toBe("b");
    expect(result.current.count).toBe(3);
    expect(result.current.subtotalPaise).toBe(11400);
    expect(result.current.switchInfo).toEqual({ fromShopName: "Shop A", toShopName: "Shop B" });
    expect(result.current.savedBaskets).toHaveLength(2);

    act(() => result.current.resumeBasket("a"));
    expect(result.current.shopId).toBe("a");
    expect(result.current.count).toBe(3);
    expect(result.current.subtotalPaise).toBe(9200);
    expect(result.current.switchInfo).toBeNull();
    act(() => result.current.setQuantity("bread", 4));
    expect(result.current.subtotalPaise).toBe(21200);
    expect(result.current.savedBaskets.find((basket) => basket.shopId === "b")?.lines[0].quantity).toBe(3);
  });

  it("clears only the active basket and preserves other saved baskets across a reload", () => {
    const first = mount();
    act(() => first.result.current.add("a", "Shop A", line("milk"), 2));
    act(() => first.result.current.add("b", "Shop B", line("eggs", 3800), 1));
    act(() => first.result.current.clear());
    expect(first.result.current.shopId).toBeNull();
    expect(first.result.current.count).toBe(0);
    expect(first.result.current.savedBaskets.map((basket) => basket.shopId)).toEqual(["a"]);
    first.unmount();

    const second = mount();
    expect(second.result.current.shopId).toBeNull();
    expect(second.result.current.savedBaskets).toHaveLength(1);
    act(() => second.result.current.resumeBasket("a"));
    expect(second.result.current.count).toBe(2);
    expect(second.result.current.subtotalPaise).toBe(5200);
  });

  it("keeps quantity controls stock-capped per shop and dismisses switch notices", () => {
    const { result } = mount();
    act(() => result.current.add("a", "Shop A", line("milk", 2600, 2), 9));
    expect(result.current.count).toBe(2);
    act(() => result.current.add("b", "Shop B", line("eggs", 3800, 3), 9));
    expect(result.current.count).toBe(3);
    act(() => result.current.setQuantity("eggs", 99));
    expect(result.current.count).toBe(99);
    expect(result.current.savedBaskets.find((basket) => basket.shopId === "a")?.lines[0].quantity).toBe(2);
    act(() => result.current.clearSwitchInfo());
    expect(result.current.switchInfo).toBeNull();
  });
});
