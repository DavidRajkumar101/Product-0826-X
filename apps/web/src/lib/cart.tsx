import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

export interface CartLine {
  shopProductId: string;
  name: string;
  unit: string;
  packSize: string | null;
  pricePaise: number;
  mrpPaise: number;
  quantity: number;
  stockQty: number;
  imageUrl?: string | null;
}

export interface StoredCart {
  shopId: string | null;
  shopName: string | null;
  lines: CartLine[];
}

interface SwitchInfo {
  fromShopName: string;
  toShopName: string;
}

interface CartState extends StoredCart {
  savedBaskets: StoredCart[];
  switchInfo: SwitchInfo | null;
  add: (shopId: string, shopName: string, line: Omit<CartLine, "quantity">, delta?: number) => void;
  setQuantity: (shopProductId: string, quantity: number) => void;
  resumeBasket: (shopId: string) => void;
  clearSwitchInfo: () => void;
  clear: () => void;
  count: number;
  subtotalPaise: number;
}

interface CartStore {
  activeShopId: string | null;
  baskets: Record<string, StoredCart>;
}

const STORAGE_KEY = "nego.cart";
const BASKETS_KEY = "nego.cartsByShop";
const EMPTY_CART: StoredCart = { shopId: null, shopName: null, lines: [] };
const CartContext = createContext<CartState | null>(null);

function readActive(): StoredCart {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const value = JSON.parse(raw) as StoredCart;
      if (value && Array.isArray(value.lines)) return value;
    }
  } catch {
    // Invalid or unavailable storage falls back to an empty active basket.
  }
  return EMPTY_CART;
}

function readBaskets(): Record<string, StoredCart> {
  try {
    const raw = localStorage.getItem(BASKETS_KEY);
    if (!raw) return {};
    const value = JSON.parse(raw) as Record<string, StoredCart>;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(([shopId, basket]) => shopId && basket && Array.isArray(basket.lines)),
    );
  } catch {
    return {};
  }
}

function initialStore(): CartStore {
  const active = readActive();
  const baskets = readBaskets();
  if (active.shopId && active.lines.length > 0) baskets[active.shopId] = active;
  return { activeShopId: active.shopId, baskets };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<CartStore>(initialStore);
  const [switchInfo, setSwitchInfo] = useState<SwitchInfo | null>(null);
  const storeRef = useRef(store);

  const update = useCallback((updater: (current: CartStore) => CartStore) => {
    const next = updater(storeRef.current);
    storeRef.current = next;
    setStore(next);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(BASKETS_KEY, JSON.stringify(store.baskets));
      const active = store.activeShopId ? store.baskets[store.activeShopId] ?? EMPTY_CART : EMPTY_CART;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(active));
    } catch {
      // In-memory baskets still work when storage is unavailable.
    }
  }, [store]);

  const add = useCallback<CartState["add"]>((shopId, shopName, line, delta = 1) => {
    const current = storeRef.current;
    const active = current.activeShopId ? current.baskets[current.activeShopId] ?? EMPTY_CART : EMPTY_CART;
    if (active.shopId !== shopId && active.lines.length > 0) {
      setSwitchInfo({ fromShopName: active.shopName ?? "Previous shop", toShopName: shopName || "New shop" });
    } else {
      setSwitchInfo(null);
    }
    update((latest) => {
      const currentActive = latest.activeShopId ? latest.baskets[latest.activeShopId] ?? EMPTY_CART : EMPTY_CART;
      const base = currentActive.shopId === shopId ? currentActive : { shopId, shopName, lines: [] as CartLine[] };
      const existing = base.lines.find((entry) => entry.shopProductId === line.shopProductId);
      const lines = existing
        ? base.lines.map((entry) =>
            entry.shopProductId === line.shopProductId
              ? { ...entry, quantity: Math.min(entry.stockQty, entry.quantity + delta) }
              : entry,
          )
        : [...base.lines, { ...line, quantity: Math.min(line.stockQty, delta) }];
      const nextActive = { shopId, shopName: shopName || base.shopName, lines: lines.filter((entry) => entry.quantity > 0) };
      return { activeShopId: shopId, baskets: { ...latest.baskets, [shopId]: nextActive } };
    });
  }, [update]);

  const setQuantity = useCallback<CartState["setQuantity"]>((shopProductId, quantity) => {
    update((current) => {
      if (!current.activeShopId) return current;
      const active = current.baskets[current.activeShopId];
      if (!active) return current;
      const nextActive = {
        ...active,
        lines: active.lines
          .map((line) => (line.shopProductId === shopProductId ? { ...line, quantity } : line))
          .filter((line) => line.quantity > 0),
      };
      return { ...current, baskets: { ...current.baskets, [current.activeShopId]: nextActive } };
    });
  }, [update]);

  const resumeBasket = useCallback((shopId: string) => {
    setSwitchInfo(null);
    update((current) => current.baskets[shopId]?.lines.length ? { ...current, activeShopId: shopId } : current);
  }, [update]);

  const clearSwitchInfo = useCallback(() => setSwitchInfo(null), []);

  const clear = useCallback(() => {
    setSwitchInfo(null);
    update((current) => {
      if (!current.activeShopId) return current;
      const baskets = { ...current.baskets };
      delete baskets[current.activeShopId];
      return { activeShopId: null, baskets };
    });
  }, [update]);

  const value = useMemo<CartState>(() => {
    const active = store.activeShopId ? store.baskets[store.activeShopId] ?? EMPTY_CART : EMPTY_CART;
    const savedBaskets = Object.values(store.baskets).filter((basket) => basket.lines.length > 0);
    const count = active.lines.reduce((total, line) => total + line.quantity, 0);
    const subtotalPaise = active.lines.reduce((total, line) => total + line.pricePaise * line.quantity, 0);
    return {
      ...active,
      savedBaskets,
      switchInfo,
      add,
      setQuantity,
      resumeBasket,
      clearSwitchInfo,
      clear,
      count,
      subtotalPaise,
    };
  }, [store, switchInfo, add, setQuantity, resumeBasket, clearSwitchInfo, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
