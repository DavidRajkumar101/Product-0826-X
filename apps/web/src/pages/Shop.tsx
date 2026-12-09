import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useCart } from "../lib/cart";
import { productName, rupees } from "../lib/format";
import { useAsync, Empty, Skeleton } from "../components/ui";

interface Shop {
  id: string;
  name: string;
  description: string | null;
  address: { line: string; area: string; city: string; lat: number; lng: number };
  rating: number;
  ratingCount: number;
  prepTimeMinutes: number;
  deliveryFeePaise: number;
  minOrderPaise: number;
  isAcceptingOrders: boolean;
  categories?: { id: string; name: string; product_count: number }[];
}

interface Listing {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  price_paise: number;
  mrp_paise: number;
  stock_qty: number;
  is_available: boolean;
  category_id: string | null;
}

interface CategoryGroup {
  id: string | null;
  name: string;
}

export default function ShopPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const cart = useCart();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const shop = useAsync(() => api<Shop>(`/shops/${id}`), [id]);
  const listings = useAsync(() => api<Listing[]>(`/shops/${id}/products`), [id]);

  const groups = useMemo(() => {
    const names = new Map<string, string>();
    for (const category of shop.data?.categories ?? []) names.set(category.id, category.name);
    const seen = new Map<string | null, { id: string | null; name: string }>();
    for (const listing of listings.data ?? []) {
      if (!seen.has(listing.category_id)) {
        seen.set(listing.category_id, {
          id: listing.category_id,
          name: listing.category_id ? names.get(listing.category_id) ?? "Aisle" : "Other",
        });
      }
    }
    return [...seen.values()];
  }, [listings.data, shop.data]);

  const visible = (listings.data ?? []).filter(
    (listing) => !activeCategory || listing.category_id === activeCategory,
  );

  const inThisShop = cart.shopId === id ? cart : null;

  return (
    <div className="page">
      <button className="btn ghost sm" style={{ width: "fit-content" }} onClick={() => navigate(-1)}>
        ← Back
      </button>

      {shop.loading ? <Skeleton height={150} /> : null}
      {shop.error ? <Empty glyph="⚠️" title="Shop not found" hint={shop.error} /> : null}
      {shop.data ? (
        <section className="panel stack">
          <div className="row">
            <div className="shop-avatar" style={{ width: 56, height: 56, fontSize: 24 }}>
              {shop.data.name.slice(0, 1)}
            </div>
            <div style={{ flex: 1 }}>
              <h2 style={{ fontFamily: "var(--display)", fontSize: 24 }}>{shop.data.name}</h2>
              <p className="small muted">
                {shop.data.address.line} · {shop.data.address.area}, {shop.data.address.city}
              </p>
            </div>
            <span className={`badge ${shop.data.isAcceptingOrders ? "" : "neutral"}`}>
              {shop.data.isAcceptingOrders ? "Open" : "Closed"}
            </span>
          </div>
          <div className="pill-row">
            <span className="badge accent">★ {shop.data.rating.toFixed(1)}</span>
            <span className="badge neutral">{shop.data.prepTimeMinutes} min prep</span>
            <span className="badge neutral">{rupees(shop.data.deliveryFeePaise)} delivery</span>
            {shop.data.minOrderPaise > 0 ? (
              <span className="badge neutral">Min {rupees(shop.data.minOrderPaise)}</span>
            ) : null}
          </div>
          {shop.data.description ? <p className="small muted">{shop.data.description}</p> : null}
        </section>
      ) : null}

      <div className="chips">
        <button className={`chip ${activeCategory === null ? "active" : ""}`} onClick={() => setActiveCategory(null)}>
          Everything
        </button>
        {groups.map((group) => (
          <button
            key={group.id ?? "other"}
            className={`chip ${activeCategory === group.id ? "active" : ""}`}
            onClick={() => setActiveCategory(group.id)}
          >
            {group.name}
          </button>
        ))}
      </div>

      {listings.loading ? (
        <div className="stack">
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </div>
      ) : null}
      {listings.error ? <Empty glyph="⚠️" title="Could not load the shelf" hint={listings.error} /> : null}
      {listings.data ? (
        <div className="panel stack">
          {visible.map((listing) => {
            const quantity =
              inThisShop?.lines.find((line) => line.shopProductId === listing.id)?.quantity ?? 0;
            return (
              <div className="product-row" key={listing.id}>
                <div className="product-thumb">{glyph(listing.name)}</div>
                <div className="product-info">
                  <h4>{productName(listing.name, listing.brand)}</h4>
                  <p>
                    {listing.pack_size ?? listing.unit}
                    {listing.stock_qty <= 5 ? ` · only ${listing.stock_qty} left` : ""}
                  </p>
                </div>
                <div style={{ display: "grid", gap: 6, justifyItems: "end" }}>
                  <div className="price-tag">
                    {rupees(listing.price_paise)}
                    {listing.mrp_paise > listing.price_paise ? (
                      <s>{rupees(listing.mrp_paise)}</s>
                    ) : null}
                  </div>
                  {quantity === 0 ? (
                    <button
                      className="btn sm secondary"
                      disabled={!listing.is_available || listing.stock_qty === 0}
                      onClick={() =>
                        cart.add(shop.data!.id, shop.data!.name, {
                          shopProductId: listing.id,
                          name: listing.name,
                          unit: listing.unit,
                          packSize: listing.pack_size,
                          pricePaise: listing.price_paise,
                          mrpPaise: listing.mrp_paise,
                          stockQty: listing.stock_qty,
                        })
                      }
                    >
                      Add
                    </button>
                  ) : (
                    <div className="qty">
                      <button onClick={() => cart.setQuantity(listing.id, quantity - 1)}>−</button>
                      <span>{quantity}</span>
                      <button
                        disabled={quantity >= listing.stock_qty}
                        onClick={() =>
                          cart.add(shop.data!.id, shop.data!.name, {
                            shopProductId: listing.id,
                            name: listing.name,
                            unit: listing.unit,
                            packSize: listing.pack_size,
                            pricePaise: listing.price_paise,
                            mrpPaise: listing.mrp_paise,
                            stockQty: listing.stock_qty,
                          })
                        }
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {inThisShop && inThisShop.count > 0 ? (
        <div
          className="panel"
          style={{
            position: "sticky",
            bottom: 86,
            display: "flex",
            alignItems: "center",
            gap: 12,
            zIndex: 10,
            borderColor: "var(--brand)",
          }}
        >
          <div style={{ flex: 1 }}>
            <strong>
              {inThisShop.count} item{inThisShop.count === 1 ? "" : "s"} · {rupees(inThisShop.subtotalPaise)}
            </strong>
            <p className="small muted">from {inThisShop.shopName}</p>
          </div>
          <Link className="btn" to="/cart">
            Review basket →
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function glyph(name: string): string {
  const value = name.toLowerCase();
  if (value.includes("milk") || value.includes("curd")) return "🥛";
  if (value.includes("egg")) return "🥚";
  if (value.includes("banana") || value.includes("apple")) return "🍎";
  if (value.includes("tomato") || value.includes("onion") || value.includes("potato")) return "🍅";
  if (value.includes("rice") || value.includes("atta") || value.includes("dal")) return "🌾";
  if (value.includes("tea") || value.includes("coffee")) return "☕";
  if (value.includes("soap") || value.includes("surf")) return "🧼";
  return "🛍️";
}
