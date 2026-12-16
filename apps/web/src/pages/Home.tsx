import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../components/Icon";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useLocation } from "../lib/location";
import { metres, productName } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { Empty, ProductCardSkeleton, ShopCardSkeleton } from "../components/ui";
import { BannerCarousel } from "../components/BannerCarousel";
import { ProductRail, type ProductHit } from "../components/ProductRail";
import { ProductCard } from "../components/ProductCard";
import { categoryArt, isBreakfast, isUnder50, shopTone } from "../lib/curated-content";
import { AppInstallCard } from "../components/AppInstallCard";
import { FavoritesStrip } from "../components/FavoritesStrip";
import { PullToRefresh, SkeletonFade, StaggeredList } from "../components/motion";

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

interface NearbyRider {
  displayName: string | null;
  vehicleType: string;
  rating: number;
  ratingCount: number;
  busy: boolean;
  lastLocationAt: string | null;
  distanceBandM: number;
}

export default function Home() {
  const { location } = useLocation();
  const { token } = useAuth();
  const { t } = useI18n();
  const [shops, setShops] = useState<ShopSummary[] | null>(null);
  const [riders, setRiders] = useState<NearbyRider[] | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<ProductHit[] | null>(null);
  const [railProducts, setRailProducts] = useState<ProductHit[] | null>(null);
  const [railError, setRailError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(async () => {
    setRefreshKey((key) => key + 1);
    await new Promise((resolve) => setTimeout(resolve, 450));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setShops(null);
    setShopError(null);
    api<{ items: ShopSummary[] }>(`/discovery/shops?lat=${location.lat}&lng=${location.lng}&radiusM=1000`)
      .then((response) => {
        if (!cancelled) setShops(response.items);
      })
      .catch((error: Error) => {
        if (!cancelled) setShopError(error.message);
      });
    return () => { cancelled = true; };
  }, [location.lat, location.lng, refreshKey]);

  useEffect(() => {
    api<Category[]>("/catalog/categories").then(setCategories).catch(() => setCategories([]));
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setRailProducts(null);
    setRailError(null);
    api<{ items: ProductHit[] }>("/catalog/products?limit=24")
      .then((response) => { if (!cancelled) setRailProducts(response.items); })
      .catch((error: Error) => { if (!cancelled) setRailError(error.message); });
    return () => { cancelled = true; };
  }, [refreshKey]);

  useEffect(() => {
    if (!token) {
      setRiders(null);
      return;
    }
    let cancelled = false;
    setRiders(null);
    api<{ items: NearbyRider[] }>(
      `/discovery/riders?lat=${location.lat}&lng=${location.lng}&radiusM=2000&limit=10`,
      { token },
    )
      .then((response) => { if (!cancelled) setRiders(response.items); })
      .catch(() => { if (!cancelled) setRiders([]); });
    return () => { cancelled = true; };
  }, [token, location.lat, location.lng, refreshKey]);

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
        .then((response) => { if (!cancelled) setProducts(response.items); })
        .catch(() => { if (!cancelled) setProducts([]); })
        .finally(() => { if (!cancelled) setSearching(false); });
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
  const openShops = shops?.filter((shop) => shop.isAcceptingOrders).length;
  const hour = now.getHours();
  const greetingKey = hour >= 5 && hour < 12
    ? "home.greeting.morning"
    : hour >= 12 && hour < 17
      ? "home.greeting.afternoon"
      : hour >= 17 && hour < 22
        ? "home.greeting.evening"
        : "home.greeting.late";
  const daypartKey = hour >= 5 && hour < 12
    ? "home.daypart.morning"
    : hour >= 12 && hour < 17
      ? "home.daypart.afternoon"
      : hour >= 17 && hour < 22
        ? "home.daypart.evening"
        : "home.daypart.late";

  function clearSearch() {
    setQuery("");
    setActiveCategory(null);
  }

  return (
    <PullToRefresh onRefresh={refresh}>
    <div className="page home-page">
      <motion.div className="welcome-strip" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div>
          <span className="welcome-overline">{t(greetingKey)}, Chennai <span aria-hidden className="icon-inline"><Icon name="sparkles" size={11} /></span></span>
          <p>{t(daypartKey)}</p>
        </div>
        <span className={`neighbourhood-status ${openShops ? "online" : ""}`}>
          <span className="live-dot" />
          {shops === null ? t("home.findingShops") : t("home.shopsOpen", { count: openShops ?? 0 })}
        </span>
      </motion.div>

      <BannerCarousel />

      <AppInstallCard compact />

      <div className="search premium-search">
        <span className="search-icon" aria-hidden>⌕</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("home.searchPlaceholder")}
          aria-label={t("home.searchPlaceholder")}
        />
        {query ? (
          <button className="search-clear" onClick={() => setQuery("")} aria-label={t("home.clearSearch")}>×</button>
        ) : (
          <span className="search-hint">{searching ? t("home.searching") : t("home.within1km")}</span>
        )}
      </div>

      <div className="chips category-chips" aria-label="Product categories">
        <motion.button whileTap={{ scale: 0.95 }} className={`chip ${activeCategory === null ? "active" : ""}`} onClick={() => setActiveCategory(null)}>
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
        <section className="section search-results">
          <div className="section-head">
            <div>
              <span className="section-eyebrow">{t("home.discovery")}</span>
              <h2>{query.trim() ? t("home.resultsFor", { query: query.trim() }) : t("home.inAisle")}</h2>
            </div>
            <button className="section-link" onClick={clearSearch}>{t("home.clear")} <span>×</span></button>
          </div>
          <SkeletonFade
            isLoaded={products !== null}
            skeleton={
              <div className="search-product-grid">
                {[0, 1, 2, 3].map((item) => <ProductCardSkeleton key={item} />)}
              </div>
            }
            content={
              products && products.length === 0 ? (
                <Empty glyph="search" title={t("home.noResults.title")} hint={t("home.noResults.hint")} />
              ) : (
                <StaggeredList staggerMs={40} containerProps={{ className: "search-product-grid" }}>
                  {products?.map((product, index) => {
                    const name = productName(product.name, product.brand);
                    const bidUrl = `/bids/new?productId=${product.id}&name=${encodeURIComponent(product.name)}`;
                    return (
                      <ProductCard
                        key={product.id}
                        name={name}
                        pack={`${product.pack_size ?? product.unit} · ${product.shop_count} shop${product.shop_count === 1 ? "" : "s"}`}
                        pricePaise={product.best_price_paise}
                        imageUrl={product.image_url}
                        icon={glyphFor(product.name, product.brand)}
                        to={bidUrl}
                        index={index}
                        action={<Link className="btn sm secondary" to={bidUrl}>Bid</Link>}
                      />
                    );
                  })}
                </StaggeredList>
              )
            }
          />
        </section>
      ) : (
        <>
          <section className="section category-section">
            <div className="section-head">
              <div>
                <span className="section-eyebrow">{t("home.aisle.eyebrow")}</span>
                <h2>{t("home.aisle.title")}</h2>
              </div>
            </div>
            <div className="category-grid">
              {flatCategories.slice(0, 8).map((category, index) => {
                const art = categoryArt(category.name);
                return (
                  <motion.button
                    key={category.id}
                    className={`category-tile tone-${index % 6}`}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setActiveCategory(category.id)}
                  >
                    {art ? <img className="category-photo" src={art} alt="" aria-hidden loading="eager" /> : null}
                    {art ? <span className="category-scrim" aria-hidden /> : null}
                    {!art ? <span className="category-glyph" aria-hidden><Icon name={categoryGlyph(category.name)} size={22} /></span> : null}
                    <span className="category-label">{category.name}</span>
                    <span className="category-arrow" aria-hidden>↗</span>
                  </motion.button>
                );
              })}
            </div>
          </section>

          <ProductRail
            id="fresh-picks"
            eyebrow="rail.fresh.eyebrow"
            title="rail.fresh.title"
            actionLabel="rail.fresh.action"
            actionTo="/bids/new"
            products={railProducts}
            error={railError}
          />
          <ProductRail
            id="breakfast"
            eyebrow="rail.breakfast.eyebrow"
            title="rail.breakfast.title"
            actionLabel="rail.breakfast.action"
            actionTo="/bids/new"
            products={railProducts}
            error={railError}
            filter={isBreakfast}
            hideOnError
          />
          <ProductRail
            id="under-50"
            eyebrow="rail.under50.eyebrow"
            title="rail.under50.title"
            actionLabel="rail.under50.action"
            actionTo="/bids/new"
            products={railProducts}
            error={railError}
            filter={isUnder50}
            hideOnError
          />

          <section className="trust-strip" aria-label="Why shop with nego">
            <div><span><Icon name="globe" size={18} /></span><p><strong>{t("trust.local.title")}</strong><small>{t("trust.local.text")}</small></p></div>
            <div><span><Icon name="shield" size={18} /></span><p><strong>{t("trust.secure.title")}</strong><small>{t("trust.secure.text")}</small></p></div>
            <div><span><Icon name="scale" size={18} /></span><p><strong>{t("trust.fair.title")}</strong><small>{t("trust.fair.text")}</small></p></div>
          </section>
        </>
      )}

      <FavoritesStrip />

      <section className="section" id="nearby">
        <div className="section-head">
          <div>
            <span className="section-eyebrow">{t("home.nearby.eyebrow")}</span>
            <h2>{t("home.nearby.title")}</h2>
          </div>
          <p>{t("home.nearby.within", { location: location.label })}</p>
        </div>
        <SkeletonFade
          isLoaded={shops !== null || shopError !== null}
          skeleton={<div className="shop-grid">{[0, 1, 2].map((item) => <ShopCardSkeleton key={item} />)}</div>}
          content={
            <>
              {shopError ? <Empty glyph="alert" title={t("home.shopsError")} hint={shopError} /> : null}
              {!shopError && shops?.length === 0 ? (
                <Empty glyph="scooter" title={t("home.noShops.title")} hint={t("home.noShops.hint")} />
              ) : null}
              {shops && shops.length > 0 ? (
                <div className="shop-grid">
                  {shops.map((shop, index) => (
                    <motion.div
                      key={shop.id}
                      initial={{ opacity: 0, y: 16 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, margin: "-30px" }}
                      transition={{ delay: Math.min(index * 0.06, 0.3), type: "spring", stiffness: 260, damping: 24 }}
                    >
                      <ShopCard shop={shop} />
                    </motion.div>
                  ))}
                </div>
              ) : null}
            </>
          }
        />
      </section>

      {token && riders && riders.length > 0 ? (
        <section className="section" id="nearby-riders">
          <div className="section-head">
            <div>
              <span className="section-eyebrow">{t("home.riders.eyebrow")}</span>
              <h2>{t("home.riders.title")}</h2>
            </div>
            <p>{t("home.riders.within", { location: location.label })}</p>
          </div>
          <div className="shop-grid">
            {riders.map((rider, index) => (
              <motion.div
                key={`${rider.displayName ?? "rider"}-${index}`}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-30px" }}
                transition={{ delay: Math.min(index * 0.06, 0.3), type: "spring", stiffness: 260, damping: 24 }}
              >
                <div className="shop-card">
                  <div className="shop-card-top">
                    <div className="shop-avatar"><span>{(rider.displayName ?? "R").slice(0, 1)}</span></div>
                    <div className="shop-card-title">
                      <h3>{rider.displayName ?? "Rider"}</h3>
                      <div className="shop-meta">
                        <span className="rating-pill"><Icon name="star" size={10} className="icon-inline" /> {rider.rating.toFixed(1)}</span>
                        <span>{rider.vehicleType}</span>
                        <span>{rider.distanceBandM === 0 ? "within 500 m" : `~${metres(rider.distanceBandM)} away`}</span>
                      </div>
                    </div>
                    <span className={`badge ${rider.busy ? "neutral" : "accent"}`}>{rider.busy ? t("home.rider.onDelivery") : t("home.rider.available")}</span>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="buy-modes">
        <div className="buy-modes-intro">
          <span className="section-eyebrow">{t("buyModes.eyebrow")}</span>
          <h2>{t("buyModes.title")}</h2>
          <p>{t("buyModes.subtitle")}</p>
        </div>
        <div className="buy-mode-grid">
          <div><span><Icon name="bolt" size={18} /></span><strong>{t("buyModes.fixed.title")}</strong><p>{t("buyModes.fixed.text")}</p></div>
          <div className="featured"><span><Icon name="bids" size={18} /></span><strong>{t("buyModes.bid.title")}</strong><p>{t("buyModes.bid.text")}</p></div>
          <div><span><Icon name="chat" size={18} /></span><strong>{t("buyModes.quote.title")}</strong><p>{t("buyModes.quote.text")}</p></div>
        </div>
      </section>
    </div>
    </PullToRefresh>
  );
}

export function ShopCard({ shop }: { shop: ShopSummary }) {
  const { t, formatMoney } = useI18n();
  return (
    <Link className="shop-card" to={`/shops/${shop.id}`}>
      <div className={`shop-card-accent shop-tone-${shopTone(shop.id)}`} aria-hidden>
        <span>{shop.name.slice(0, 1)}</span>
      </div>
      <div className="shop-card-top">
        <motion.div
          className="shop-avatar"
          layoutId={`shop-avatar-${shop.id}`}
          initial={false}
        >
          <span>{shop.name.slice(0, 1)}</span>
        </motion.div>
        <div className="shop-card-title">
          <motion.h3
            layoutId={`shop-name-${shop.id}`}
            initial={false}
          >
            {shop.name}
          </motion.h3>
          <div className="shop-meta">
            <span className="rating-pill"><Icon name="star" size={10} className="icon-inline" /> {shop.rating.toFixed(1)}</span>
            <span>{shop.area}</span>
            {shop.distanceM !== undefined ? <span>{metres(shop.distanceM)} away</span> : null}
          </div>
        </div>
        <span className="shop-open-indicator" aria-hidden>↗</span>
      </div>
      <div className="shop-delivery-row">
        <span><b>{shop.prepTimeMinutes} min</b><small>{t("shop.prepTime")}</small></span>
        <i />
        <span><b>{formatMoney(shop.deliveryFeePaise)}</b><small>{t("shop.delivery")}</small></span>
        <i />
        <span><b>{shop.listingCount ?? t("shop.local")}</b><small>{shop.listingCount ? t("shop.products") : t("shop.favourites")}</small></span>
      </div>
      <div className="shop-foot">
        <span className={`badge ${shop.isAcceptingOrders ? "open" : "neutral"}`}>
          {shop.isAcceptingOrders ? <span className="live-dot" /> : null}
          {shop.isAcceptingOrders ? t("shop.openNow") : t("shop.closed")}
        </span>
        <span className="shop-browse">{t("shop.browse")} <b>→</b></span>
      </div>
    </Link>
  );
}

function categoryGlyph(name: string): IconName {
  const value = name.toLowerCase();
  if (value.includes("fruit") || value.includes("veget")) return "leaf";
  if (value.includes("dairy") || value.includes("milk") || value.includes("bread") || value.includes("egg")) return "droplet";
  if (value.includes("staple") || value.includes("rice") || value.includes("atta")) return "basket";
  if (value.includes("snack") || value.includes("biscuit")) return "cookie";
  if (value.includes("drink") || value.includes("beverage") || value.includes("tea")) return "cup";
  if (value.includes("home") || value.includes("clean")) return "droplet";
  if (value.includes("care") || value.includes("beauty")) return "droplet";
  return "bag";
}

function glyphFor(name: string, brand: string | null): IconName {
  const haystack = `${name} ${brand ?? ""}`.toLowerCase();
  if (haystack.includes("milk") || haystack.includes("curd")) return "droplet";
  if (haystack.includes("egg")) return "basket";
  if (haystack.includes("banana") || haystack.includes("apple")) return "leaf";
  if (haystack.includes("tomato") || haystack.includes("onion") || haystack.includes("potato")) return "leaf";
  if (haystack.includes("rice") || haystack.includes("atta") || haystack.includes("dal")) return "basket";
  if (haystack.includes("oil")) return "droplet";
  if (haystack.includes("tea") || haystack.includes("coffee")) return "cup";
  if (haystack.includes("water") || haystack.includes("juice")) return "cup";
  if (haystack.includes("soap") || haystack.includes("surf") || haystack.includes("vim")) return "droplet";
  if (haystack.includes("biscuit") || haystack.includes("chip")) return "cookie";
  return "bag";
}
