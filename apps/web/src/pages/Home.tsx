import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useLocation } from "../lib/location";
import { metres, productName, rupees } from "../lib/format";
import { Empty, Section, Skeleton } from "../components/ui";
import { ProductImage } from "../components/ProductImage";

interface ShopSummary {
  id: string;
  name: string;
  area: string;
  rating: number;
  ratingCount: number;
  prepTimeMinutes: number;
  deliveryFeePaise: number;
  distanceM?: number;
  listingCount?: number;
  isOpen: boolean;
  isAcceptingOrders: boolean;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  children?: Category[];
}

interface ProductHit {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  best_price_paise: number | null;
  shop_count: number;
  image_url: string | null;
}

export default function Home() {
  const { location } = useLocation();
  const [shops, setShops] = useState<ShopSummary[] | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<ProductHit[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setShops(null);
    api<{ items: ShopSummary[] }>(
      `/discovery/shops?lat=${location.lat}&lng=${location.lng}&radiusM=1000`,
    )
      .then((response) => {
        if (!cancelled) setShops(response.items);
      })
      .catch((error: Error) => {
        if (!cancelled) setShopError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [location.lat, location.lng]);

  useEffect(() => {
    api<Category[]>("/catalog/categories")
      .then((response) => setCategories(response))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    if (!query.trim() && !activeCategory) {
      setProducts(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (activeCategory) params.set("categoryId", activeCategory);
      params.set("limit", "24");
      api<{ items: ProductHit[] }>(`/catalog/products?${params.toString()}`)
        .then((response) => {
          if (!cancelled) setProducts(response.items);
        })
        .catch(() => {
          if (!cancelled) setProducts([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, activeCategory]);

  const flatCategories = useMemo(() => {
    const flat: Category[] = [];
    const walk = (list: Category[]) => {
      for (const entry of list) {
        flat.push(entry);
        if (entry.children) walk(entry.children);
      }
    };
    walk(categories);
    return flat;
  }, [categories]);

  const showResults = Boolean(query.trim() || activeCategory);

  return (
    <div className="page">
      <motion.section
        className="hero"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 220, damping: 26 }}
      >
        <div className="hero-grid">
          <div>
            <span className="badge accent" style={{ marginBottom: 12 }}>
              Chennai · 1 km market
            </span>
            <h1>Your street. Your price.</h1>
            <p>
              Shop the shops around you, or tell them what you want to pay and let the
              neighbourhood compete for your basket.
            </p>
            <div className="hero-actions">
              <Link className="btn accent" to="/bids/new">
                🤝 Name your price
              </Link>
              <a className="btn secondary" href="#nearby">
                Browse shops
              </a>
            </div>
          </div>
          <div className="hero-callout">
            <h3>How bidding works</h3>
            <p>Post your basket with a target price. Nearby shops accept or counter in two minutes. Pick the best total, then pay on delivery.</p>
          </div>
        </div>
      </motion.section>

      <div className="search">
        <span aria-hidden>🔍</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search milk, tomato, atta…"
          aria-label="Search products"
        />
        {searching ? <span className="search-hint">searching…</span> : <span className="search-hint">1 km</span>}
      </div>

      <div className="chips">
        <motion.button
          whileTap={{ scale: 0.95 }}
          className={`chip ${activeCategory === null ? "active" : ""}`}
          onClick={() => setActiveCategory(null)}
        >
          All
        </motion.button>
        {flatCategories.slice(0, 10).map((category) => (
          <motion.button
            key={category.id}
            whileTap={{ scale: 0.95 }}
            className={`chip ${activeCategory === category.id ? "active" : ""}`}
            onClick={() => setActiveCategory(activeCategory === category.id ? null : category.id)}
          >
            {category.name}
          </motion.button>
        ))}
      </div>

      {showResults ? (
        <Section
          title={query.trim() ? `Results for “${query.trim()}”` : "In this aisle"}
          action={
            <button
              className="link-quiet"
              onClick={() => {
                setQuery("");
                setActiveCategory(null);
              }}
            >
              Clear
            </button>
          }
        >
          {products === null ? (
            <div className="stack">
              <Skeleton />
              <Skeleton />
              <Skeleton />
            </div>
          ) : products.length === 0 ? (
            <Empty glyph="🔎" title="Nothing in the aisle yet" hint="Try milk, eggs, atta or tomato." />
          ) : (
            <div className="panel stack">
              {products.map((product, index) => (
                <motion.div
                  className="product-row"
                  key={product.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(index * 0.035, 0.3), duration: 0.22 }}
                >
                  <ProductImage
                    src={product.image_url}
                    alt={productName(product.name, product.brand)}
                    emoji={glyphFor(product.name, product.brand)}
                  />
                  <div className="product-info">
                    <h4>{productName(product.name, product.brand)}</h4>
                    <p>
                      {product.pack_size ?? product.unit} · {product.shop_count} shop
                      {product.shop_count === 1 ? "" : "s"} nearby
                    </p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="price-tag">
                      {product.best_price_paise ? rupees(product.best_price_paise) : "—"}
                    </div>
                    <Link
                      className="link-quiet"
                      to={`/bids/new?productId=${product.id}&name=${encodeURIComponent(product.name)}`}
                    >
                      Bid
                    </Link>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </Section>
      ) : null}

      <section className="section" id="nearby">
        <div className="section-head">
          <h2>Nearby shops</h2>
          <p>within 1 km of {location.label}</p>
        </div>
        {shopError ? <Empty glyph="⚠️" title="Could not load shops" hint={shopError} /> : null}
        {!shopError && shops === null ? (
          <div className="shop-grid">
            <Skeleton height={132} />
            <Skeleton height={132} />
            <Skeleton height={132} />
          </div>
        ) : null}
        {!shopError && shops && shops.length === 0 ? (
          <Empty glyph="🛵" title="No shops deliver here yet" hint="We are expanding across Chennai. Try T. Nagar." />
        ) : null}
        {shops && shops.length > 0 ? (
          <div className="shop-grid">
            {shops.map((shop, index) => (
              <motion.div
                key={shop.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(index * 0.06, 0.3), type: "spring", stiffness: 260, damping: 24 }}
              >
                <ShopCard shop={shop} />
              </motion.div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="panel" style={{ display: "grid", gap: 10 }}>
        <div className="row wrap">
          <span className="badge">Three ways to buy</span>
          <span className="badge accent">FIXED</span>
          <span className="badge neutral">BID</span>
          <span className="badge neutral">QUOTE</span>
        </div>
        <p className="small muted">
          Fixed prices when you want speed. A bid when you know what a basket should cost.
          A quote when the shop should inspect and price it for you.
        </p>
      </section>
    </div>
  );
}

export function ShopCard({ shop }: { shop: ShopSummary }) {
  return (
    <Link className="shop-card" to={`/shops/${shop.id}`}>
      <div className="shop-card-top">
        <div className="shop-avatar">{shop.name.slice(0, 1)}</div>
        <div style={{ minWidth: 0 }}>
          <h3>{shop.name}</h3>
          <div className="shop-meta">
            <span className="rating-pill">★ {shop.rating.toFixed(1)}</span>
            <span>{shop.area}</span>
            {shop.distanceM !== undefined ? <span>{metres(shop.distanceM)}</span> : null}
          </div>
        </div>
      </div>
      <div className="shop-foot">
        <span>
          {shop.prepTimeMinutes} min · {rupees(shop.deliveryFeePaise)} delivery
        </span>
        <span className={`badge ${shop.isAcceptingOrders ? "" : "neutral"}`}>
          {shop.isAcceptingOrders ? "Open now" : "Closed"}
        </span>
      </div>
    </Link>
  );
}

function glyphFor(name: string, brand: string | null): string {
  const haystack = `${name} ${brand ?? ""}`.toLowerCase();
  if (haystack.includes("milk") || haystack.includes("curd")) return "🥛";
  if (haystack.includes("egg")) return "🥚";
  if (haystack.includes("banana") || haystack.includes("apple")) return "🍎";
  if (haystack.includes("tomato") || haystack.includes("onion") || haystack.includes("potato")) return "🍅";
  if (haystack.includes("rice") || haystack.includes("atta") || haystack.includes("dal")) return "🌾";
  if (haystack.includes("oil")) return "🧴";
  if (haystack.includes("tea") || haystack.includes("coffee")) return "☕";
  if (haystack.includes("water") || haystack.includes("juice")) return "🥤";
  if (haystack.includes("soap") || haystack.includes("surf") || haystack.includes("vim")) return "🧼";
  if (haystack.includes("biscuit") || haystack.includes("chip")) return "🍪";
  return "🛍️";
}
