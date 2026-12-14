import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { productName, rupees } from "../lib/format";
import { Empty, Field } from "./ui";

interface ProductHit {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  best_price_paise: number | null;
  shop_count: number;
}

interface Category {
  id: string;
  name: string;
}

interface CreatedProduct {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  is_active: boolean;
  reused?: boolean;
}

/**
 * Wave 5 go-live: shopkeepers add inventory either by reusing a product from
 * the global catalogue or by creating a new global product — either way the
 * listing carries the shop's own price and stock.
 */
export function AddProductPanel({ onDone, onToast }: { onDone: () => void; onToast: (message: string) => void }) {
  const { token } = useAuth();
  const [mode, setMode] = useState<"browse" | "new">("browse");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductHit[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null);
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("10");
  const [busy, setBusy] = useState(false);
  // new-product form
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [unit, setUnit] = useState("pc");
  const [packSize, setPackSize] = useState("");
  const [categoryId, setCategoryId] = useState("");

  useEffect(() => {
    api<Category[]>("/catalog/categories").then(setCategories).catch(() => setCategories([]));
  }, []);

  const search = useCallback(() => {
    const q = query.trim();
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    params.set("limit", "12");
    api<{ items: ProductHit[] }>(`/catalog/products?${params.toString()}`)
      .then((response) => setResults(response.items))
      .catch(() => setResults([]));
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(search, 250);
    return () => clearTimeout(timer);
  }, [search]);

  async function addListing(productId: string, label: string) {
    if (!token) return;
    const pricePaise = Math.round(Number(price) * 100);
    if (!Number.isFinite(pricePaise) || pricePaise < 1) {
      onToast("Enter a price above ₹0");
      return;
    }
    setBusy(true);
    try {
      await api("/merchant/shop/products", {
        method: "POST",
        token,
        body: { productId, pricePaise, stockQty: Math.max(0, Math.floor(Number(stock) || 0)) },
      });
      onToast(`Listed “${label}” at ${rupees(pricePaise)}`);
      setSelected(null);
      setPrice("");
      onDone();
    } catch (cause) {
      onToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function createAndList() {
    if (!token || !name.trim()) {
      onToast("Give the product a name");
      return;
    }
    setBusy(true);
    try {
      const created = await api<CreatedProduct>("/merchant/products", {
        method: "POST",
        token,
        body: {
          name: name.trim(),
          brand: brand.trim() || undefined,
          unit: unit.trim() || "pc",
          packSize: packSize.trim() || undefined,
          categoryId: categoryId || undefined,
        },
      });
      await addListing(created.id, productName(created.name, created.brand));
      if (!created.reused) setName("");
    } catch (cause) {
      onToast((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="panel stack" aria-label="Add product">
      <div className="row wrap">
        <div style={{ flex: 1 }}>
          <h2 style={{ fontSize: 17 }}>Add to your shop</h2>
          <p className="small muted">Pick a product from the global catalogue, or create a new one — you set your own price and stock.</p>
        </div>
        <div className="tabs">
          <button className={mode === "browse" ? "active" : ""} onClick={() => setMode("browse")}>Browse catalogue</button>
          <button className={mode === "new" ? "active" : ""} onClick={() => setMode("new")}>New product</button>
        </div>
      </div>

      {mode === "browse" ? (
        <>
          <Field label="Search the global catalogue">
            <input className="input" placeholder="milk, eggs, atta…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search products" />
          </Field>
          {!results ? null : results.length === 0 ? (
            <Empty glyph="search" title="No catalogue match" hint="Try another name, or use “New product”." />
          ) : (
            <div className="stack">
              {results.map((product) => (
                <button
                  key={product.id}
                  className={`list-card pick ${selected?.id === product.id ? "active" : ""}`}
                  onClick={() => setSelected({ id: product.id, label: productName(product.name, product.brand) })}
                >
                  <div>
                    <h4>{productName(product.name, product.brand)}</h4>
                    <p className="small muted">
                      {product.pack_size ?? product.unit}
                      {product.best_price_paise ? ` · from ${rupees(product.best_price_paise)}` : ""}
                      {product.shop_count ? ` · ${product.shop_count} shop${product.shop_count === 1 ? "" : "s"}` : ""}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="grid-2">
          <Field label="Product name"><input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Toor dal" /></Field>
          <Field label="Brand (optional)"><input className="input" value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="e.g. Tata" /></Field>
          <Field label="Unit"><input className="input" value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="pc / kg / L" /></Field>
          <Field label="Pack size (optional)"><input className="input" value={packSize} onChange={(event) => setPackSize(event.target.value)} placeholder="e.g. 1 kg" /></Field>
          <Field label="Category">
            <select className="input" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">—</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </Field>
        </div>
      )}

      {selected || mode === "new" ? (
        <div className="row wrap" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
          {selected ? <strong className="small">{selected.label}</strong> : null}
          <label className="field" style={{ width: 110 }}>
            <span className="hint">Your ₹ price</span>
            <input className="input" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="0" />
          </label>
          <label className="field" style={{ width: 90 }}>
            <span className="hint">Stock</span>
            <input className="input" inputMode="numeric" value={stock} onChange={(event) => setStock(event.target.value.replace(/\D/g, ""))} />
          </label>
          <button
            className="btn sm"
            disabled={busy || (mode === "browse" && !selected)}
            onClick={() => (mode === "browse" && selected ? addListing(selected.id, selected.label) : createAndList())}
          >
            {busy ? "Saving…" : mode === "browse" ? "Add to my shop" : "Create & list"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
