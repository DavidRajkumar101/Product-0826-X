import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../components/Icon";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { productName } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { useAsync, Empty, Skeleton, ProductCardSkeleton } from "../components/ui";
import { ProductCard } from "../components/ProductCard";
import { PullToRefresh, SkeletonFade, StaggeredList } from "../components/motion";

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
  image_url: string | null;
}

export default function ShopPage() {
  const { t, formatMoney } = useI18n();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const cart = useCart();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(async () => {
    setRefreshKey((key) => key + 1);
    await new Promise((resolve) => setTimeout(resolve, 450));
  }, []);

  const shop = useAsync(() => api<Shop>(`/shops/${id}`), [id, refreshKey]);
  const listings = useAsync(() => api<Listing[]>(`/shops/${id}/products`), [id, refreshKey]);

  const groups = useMemo(() => {
    const names = new Map<string, string>();
    for (const category of shop.data?.categories ?? []) names.set(category.id, category.name);
    const seen = new Map<string | null, { id: string | null; name: string }>();
    for (const listing of listings.data ?? []) {
      if (!seen.has(listing.category_id)) {
        seen.set(listing.category_id, {
          id: listing.category_id,
          name: listing.category_id ? names.get(listing.category_id) ?? t("shopPage.aisleGroup") : t("shopPage.otherGroup"),
        });
      }
    }
    return [...seen.values()];
  }, [listings.data, shop.data, t]);

  const visible = (listings.data ?? []).filter((listing) => {
    const inCategory = !activeCategory || listing.category_id === activeCategory;
    const haystack = productName(listing.name, listing.brand).toLowerCase();
    return inCategory && (!query.trim() || haystack.includes(query.trim().toLowerCase()));
  });
  const inThisShop = cart.shopId === id ? cart : null;
  const savings = inThisShop?.lines.reduce(
    (total, line) => total + Math.max(0, line.mrpPaise - line.pricePaise) * line.quantity,
    0,
  ) ?? 0;

  return (
    <PullToRefresh onRefresh={refresh}>
    <div className="page shop-page">
      <button className="back-link" onClick={() => navigate(-1)}>{t("shopPage.back")}</button>

      {shop.loading ? <Skeleton height={230} /> : null}
      {shop.error ? <Empty glyph="alert" title={t("shopPage.notFound")} hint={shop.error} /> : null}
      {shop.data ? (
        <section className="shop-hero">
          <div className="shop-hero-pattern" aria-hidden />
          <div className="shop-hero-main">
            <motion.div
              className="shop-hero-avatar"
              layoutId={`shop-avatar-${shop.data.id}`}
              initial={false}
            >
              {shop.data.name.slice(0, 1)}
            </motion.div>
            <div className="shop-hero-copy">
              <span className={`badge ${shop.data.isAcceptingOrders ? "open" : "neutral"}`}>
                {shop.data.isAcceptingOrders ? <span className="live-dot" /> : null}
                {shop.data.isAcceptingOrders ? t("shopPage.open") : t("shopPage.closed")}
              </span>
              <motion.h1
                layoutId={`shop-name-${shop.data.id}`}
                initial={false}
              >
                {shop.data.name}
              </motion.h1>
              <p>{shop.data.address.line} · {shop.data.address.area}, {shop.data.address.city}</p>
            </div>
            <FavoriteToggle shopId={shop.data.id} />
          </div>
          <div className="shop-hero-metrics">
            <div><span className="metric-icon"><Icon name="star" size={16} /></span><strong>{shop.data.rating.toFixed(1)}</strong><small>{t("shopPage.ratings", { count: shop.data.ratingCount })}</small></div>
            <div><span className="metric-icon">◷</span><strong>{shop.data.prepTimeMinutes} min</strong><small>{t("shopPage.preparation")}</small></div>
            <div><span className="metric-icon"><Icon name="scooter" size={16} /></span><strong>{formatMoney(shop.data.deliveryFeePaise)}</strong><small>{t("shopPage.deliveryFee")}</small></div>
            {shop.data.minOrderPaise > 0 ? <div><span className="metric-icon"><Icon name="basket" size={16} /></span><strong>{formatMoney(shop.data.minOrderPaise)}</strong><small>{t("shopPage.minimumOrder")}</small></div> : null}
          </div>
          {shop.data.description ? <p className="shop-description">{shop.data.description}</p> : null}
        </section>
      ) : null}

      <div className="shop-catalog-head">
        <div>
          <span className="section-eyebrow">{t("shopPage.shelfEyebrow")}</span>
          <h2>{t("shopPage.shelfTitle")}</h2>
        </div>
        <span className="small muted">{t("shopPage.productCount", { count: listings.data?.length ?? 0 })}</span>
      </div>

      <div className="search shop-search">
        <span className="search-icon" aria-hidden>⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("shopPage.searchIn", { shop: shop.data?.name ?? "" })} aria-label={t("shopPage.searchAria")} />
        {query ? <button className="search-clear" onClick={() => setQuery("")} aria-label={t("shopPage.clearSearch")}>×</button> : null}
      </div>

      <div className="chips">
        <button className={`chip ${activeCategory === null ? "active" : ""}`} onClick={() => setActiveCategory(null)}>{t("shopPage.everything")}</button>
        {groups.map((group) => (
          <button key={group.id ?? "other"} className={`chip ${activeCategory === group.id ? "active" : ""}`} onClick={() => setActiveCategory(group.id)}>
            {group.name}
          </button>
        ))}
      </div>

      <SkeletonFade
        isLoaded={!listings.loading}
        skeleton={<div className="shop-product-grid">{[0, 1, 2, 3].map((item) => <ProductCardSkeleton key={item} />)}</div>}
        content={
          <>
      {listings.error ? <Empty glyph="alert" title={t("shopPage.shelfError")} hint={listings.error} /> : null}
      {listings.data && visible.length === 0 ? <Empty glyph="search" title={t("shopPage.noMatching")} hint={t("shopPage.noMatchingHint")} /> : null}
      {listings.data ? (
        <StaggeredList staggerMs={40} containerProps={{ className: "shop-product-grid" }}>
          {visible.map((listing, index) => {
            const quantity = inThisShop?.lines.find((line) => line.shopProductId === listing.id)?.quantity ?? 0;
            const line = {
              shopProductId: listing.id,
              name: listing.name,
              unit: listing.unit,
              packSize: listing.pack_size,
              pricePaise: listing.price_paise,
              mrpPaise: listing.mrp_paise,
              stockQty: listing.stock_qty,
              imageUrl: listing.image_url,
            };
            const action = (
              <AnimatePresence mode="wait" initial={false}>
                {quantity === 0 ? (
                  <motion.button
                    key="add"
                    className="btn sm shop-add"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    whileTap={{ scale: 0.94 }}
                    disabled={!listing.is_available || listing.stock_qty === 0 || !shop.data?.isAcceptingOrders}
                    onClick={() => cart.add(id, shop.data?.name ?? "Shop", line)}
                  >
                    {listing.is_available && listing.stock_qty > 0 ? t("shopPage.add") : t("shopPage.soldOut")}
                  </motion.button>
                ) : (
                  <motion.div key="stepper" className="qty" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
                    <button onClick={() => cart.setQuantity(listing.id, quantity - 1)} aria-label={t("shopPage.removeOne", { name: listing.name })}>−</button>
                    <motion.span key={quantity} initial={{ scale: 1.25, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }}>{quantity}</motion.span>
                    <button disabled={quantity >= listing.stock_qty} onClick={() => cart.add(id, shop.data?.name ?? t("shopPage.fallbackShop"), line)} aria-label={t("shopPage.addOne", { name: listing.name })}>+</button>
                  </motion.div>
                )}
              </AnimatePresence>
            );
            return (
              <ProductCard
                key={listing.id}
                name={productName(listing.name, listing.brand)}
                pack={listing.pack_size ?? listing.unit}
                pricePaise={listing.price_paise}
                mrpPaise={listing.mrp_paise}
                imageUrl={listing.image_url}
                icon={glyph(listing.name)}
                eyebrow={listing.stock_qty <= 5 && listing.stock_qty > 0 ? t("shopPage.onlyLeft", { count: listing.stock_qty }) : undefined}
                index={index}
                productId={listing.id}
                action={action}
              />
            );
          })}
        </StaggeredList>
      ) : null}
          </>
        }
      />

      <ShopReviews shopId={id} />

      <AnimatePresence>
        {inThisShop && inThisShop.count > 0 ? (
          <motion.div
            className="floating-cart"
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 36, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
          >
            <div className="floating-cart-icon"><Icon name="basket" size={20} /><span>{inThisShop.count}</span></div>
            <div className="floating-cart-copy">
              <motion.strong key={inThisShop.subtotalPaise} initial={{ scale: 1.08 }} animate={{ scale: 1 }}>
                {formatMoney(inThisShop.subtotalPaise)}
              </motion.strong>
              <p>{savings > 0
                ? t("shopPage.savings", { count: inThisShop.count, amount: formatMoney(savings) })
                : t("shopPage.fromShop", { count: inThisShop.count, shop: inThisShop.shopName ?? "" })}</p>
            </div>
            <Link className="btn accent" to="/cart">{t("shopPage.reviewBasket")} <span>→</span></Link>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
    </PullToRefresh>
  );
}

function FavoriteToggle({ shopId }: { shopId: string }) {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const [favorited, setFavorited] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token || user?.role !== "CUSTOMER") { setFavorited(null); return; }
    let cancelled = false;
    api<{ shopId: string }[]>("/favorites", { token })
      .then((list) => { if (!cancelled) setFavorited(list.some((entry) => entry.shopId === shopId)); })
      .catch(() => { if (!cancelled) setFavorited(false); });
    return () => { cancelled = true; };
  }, [token, user, shopId]);

  if (!token || user?.role !== "CUSTOMER" || favorited === null) return null;

  const toggle = async () => {
    setBusy(true);
    try {
      if (favorited) {
        await api(`/favorites/${shopId}`, { token, method: "DELETE" });
        setFavorited(false);
      } else {
        await api(`/favorites/${shopId}`, { token, method: "POST" });
        setFavorited(true);
      }
    } catch {
      // ignore — next mount re-syncs
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      className={`fav-toggle ${favorited ? "active" : ""}`}
      disabled={busy}
      onClick={toggle}
      aria-pressed={favorited}
      aria-label={favorited ? t("shopPage.favoriteRemove") : t("shopPage.favoriteAdd")}
      title={favorited ? t("shopPage.favorited") : t("shopPage.favoriteAdd")}
    >
      {favorited ? <Icon name="heart" size={18} /> : <Icon name="heartOutline" size={18} />}
    </button>
  );
}

interface ShopReview {
  id: string;
  reviewer: string;
  rating: number;
  comment: string | null;
  orderCode: string;
  verified: boolean;
  createdAt: string;
}

function ShopReviews({ shopId }: { shopId: string }) {
  const { t } = useI18n();
  const reviews = useAsync(() => api<ShopReview[]>(`/shops/${shopId}/reviews?limit=10`), [shopId]);
  if (reviews.loading || !reviews.data || reviews.data.length === 0) return null;
  return (
    <section className="panel stack" aria-label={t("shopPage.reviewsAria")}>
      <div className="section-head">
        <div>
          <span className="section-eyebrow">{t("shopPage.reviewsEyebrow")}</span>
          <h2>{t("shopPage.reviewsTitle")}</h2>
        </div>
        <span className="small muted">{t("shopPage.reviewCount", { count: reviews.data.length })}</span>
      </div>
      <div className="stack">
        {reviews.data.map((review) => (
          <div key={review.id} className="review-row">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>{review.reviewer}</strong>
              <span className="badge accent" title={t("shopPage.verifiedTitle", { code: review.orderCode })}><Icon name="check" size={11} className="icon-inline" /> {t("shopPage.verified", { code: review.orderCode })}</span>
            </div>
            <span className="rating-pill"><Icon name="star" size={10} className="icon-inline" /> {review.rating}/5</span>
            {review.comment ? <p className="small">{review.comment}</p> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function glyph(name: string): IconName {
  const value = name.toLowerCase();
  if (value.includes("milk") || value.includes("curd")) return "droplet";
  if (value.includes("egg")) return "basket";
  if (value.includes("banana") || value.includes("apple")) return "leaf";
  if (value.includes("tomato") || value.includes("onion") || value.includes("potato")) return "leaf";
  if (value.includes("rice") || value.includes("atta") || value.includes("dal")) return "basket";
  if (value.includes("tea") || value.includes("coffee")) return "cup";
  if (value.includes("soap") || value.includes("surf")) return "droplet";
  return "bag";
}
