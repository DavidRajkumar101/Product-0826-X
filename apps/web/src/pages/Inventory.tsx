import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { productName, rupees } from "../lib/format";
import { ProductImage } from "../components/ProductImage";
import { AddProductPanel } from "../components/AddProductPanel";
import { Empty, Skeleton, Toast } from "../components/ui";

interface ShopInfo {
  id: string;
  name: string;
  isOpen: boolean;
  status: string;
}

interface Listing {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  price_paise: number;
  stock_qty: number;
  is_available: boolean;
  image_url: string | null;
}

export default function Inventory() {
  const { token } = useAuth();
  const [shop, setShop] = useState<ShopInfo | null>(null);
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyShop, setBusyShop] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    api<ShopInfo[]>("/merchant/shops", { token })
      .then((shops) => setShop(shops[0] ?? null))
      .catch((cause: Error) => setError(cause.message));
    api<Listing[]>("/merchant/shop/products", { token })
      .then(setListings)
      .catch((cause: Error) => setError(cause.message));
  }, [token]);

  useEffect(load, [load]);

  async function toggleShop() {
    if (!token || !shop) return;
    setBusyShop(true);
    try {
      const updated = await api<ShopInfo>(`/merchant/shops/${shop.id}`, {
        method: "PATCH",
        token,
        body: { isOpen: !shop.isOpen },
      });
      setShop(updated);
      setToast(updated.isOpen ? "Shop opened" : "Shop closed");
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusyShop(false);
    }
  }

  return (
    <div className="stack">
      <section className="panel stack">
        <div className="row wrap">
          <div style={{ flex: 1 }}>
            <h2 style={{ fontSize: 18 }}>Inventory</h2>
            <p className="small muted">Edit price, stock and availability without leaving the counter.</p>
          </div>
          {shop ? (
            <button className={`btn ${shop.isOpen ? "secondary" : ""}`} disabled={busyShop} onClick={toggleShop}>
              {shop.isOpen ? "Close shop" : "Open shop"}
            </button>
          ) : null}
          <button className="btn sm" onClick={() => setAdding((value) => !value)}>
            {adding ? "Close" : "＋ Add product"}
          </button>
        </div>
      </section>

      {adding ? <AddProductPanel onDone={() => { setAdding(false); load(); }} onToast={setToast} /> : null}

      {error ? <Empty glyph="alert" title="Could not load inventory" hint={error} /> : null}
      {!listings ? <Skeleton height={100} /> : null}
      {listings?.map((listing) => (
        <ListingRow key={listing.id} listing={listing} onSaved={load} onToast={setToast} />
      ))}
      <Toast message={toast} />
    </div>
  );
}

function ListingRow({
  listing,
  onSaved,
  onToast,
}: {
  listing: Listing;
  onSaved: () => void;
  onToast: (message: string) => void;
}) {
  const { token } = useAuth();
  const [price, setPrice] = useState((listing.price_paise / 100).toFixed(0));
  const [stock, setStock] = useState(String(listing.stock_qty));
  const [available, setAvailable] = useState(listing.is_available);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!token) return;
    setBusy(true);
    try {
      await api(`/merchant/shop-products/${listing.id}`, {
        method: "PATCH",
        token,
        body: {
          pricePaise: Math.max(1, Math.round(Number(price) * 100)),
          stockQty: Math.max(0, Math.floor(Number(stock))),
          isAvailable: available,
        },
      });
      onToast("Listing updated");
      onSaved();
    } catch (cause) {
      onToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="list-card">
      <div className="row wrap">
        <ProductImage src={listing.image_url} alt={productName(listing.name, listing.brand)} icon="bag" />
        <div style={{ flex: 1, minWidth: 160 }}>
          <h4>{productName(listing.name, listing.brand)}</h4>
          <p className="small muted">
            {listing.pack_size ?? listing.unit}
            {listing.stock_qty <= 5 ? ` · only ${listing.stock_qty} left` : ""}
          </p>
        </div>
        <label className="field" style={{ width: 90 }}>
          <span className="hint">₹ price</span>
          <input inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
        </label>
        <label className="field" style={{ width: 76 }}>
          <span className="hint">Stock</span>
          <input inputMode="numeric" value={stock} onChange={(event) => setStock(event.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} />
          <span className="small">Available</span>
        </label>
        <button className="btn sm" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}
