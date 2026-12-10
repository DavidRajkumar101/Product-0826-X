import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

interface CartState {
  shopId: string | null;
  shopName: string | null;
  lines: CartLine[];
  add: (shopId: string, shopName: string, line: Omit<CartLine, "quantity">, delta?: number) => void;
  setQuantity: (shopProductId: string, quantity: number) => void;
  clear: () => void;
  count: number;
  subtotalPaise: number;
}

const STORAGE_KEY = "nego.cart";
const CartContext = createContext<CartState | null>(null);

interface StoredCart {
  shopId: string | null;
  shopName: string | null;
  lines: CartLine[];
}

function read(): StoredCart {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as StoredCart;
  } catch {
    /* ignore */
  }
  return { shopId: null, shopName: null, lines: [] };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<StoredCart>(read);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
  }, [cart]);

  const add = useCallback<CartState["add"]>((shopId, shopName, line, delta = 1) => {
    setCart((current) => {
      // A cart belongs to one shop: switching shops starts a new basket.
      const base = current.shopId === shopId ? current : { shopId, shopName, lines: [] };
      const existing = base.lines.find((entry) => entry.shopProductId === line.shopProductId);
      const lines = existing
        ? base.lines.map((entry) =>
            entry.shopProductId === line.shopProductId
              ? { ...entry, quantity: Math.min(entry.stockQty, entry.quantity + delta) }
              : entry,
          )
        : [...base.lines, { ...line, quantity: Math.min(line.stockQty, delta) }];
      return { shopId, shopName, lines: lines.filter((entry) => entry.quantity > 0) };
    });
  }, []);

  const setQuantity = useCallback<CartState["setQuantity"]>((shopProductId, quantity) => {
    setCart((current) => ({
      ...current,
      lines: current.lines
        .map((line) => (line.shopProductId === shopProductId ? { ...line, quantity } : line))
        .filter((line) => line.quantity > 0),
    }));
  }, []);

  const clear = useCallback(() => setCart({ shopId: null, shopName: null, lines: [] }), []);

  const value = useMemo<CartState>(() => {
    const count = cart.lines.reduce((total, line) => total + line.quantity, 0);
    const subtotalPaise = cart.lines.reduce((total, line) => total + line.pricePaise * line.quantity, 0);
    return { ...cart, add, setQuantity, clear, count, subtotalPaise };
  }, [cart, add, setQuantity, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
