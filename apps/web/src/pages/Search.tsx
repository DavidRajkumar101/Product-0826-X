import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { productName } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { Empty, ProductCardSkeleton } from "../components/ui";
import { PullToRefresh, SkeletonFade, StaggeredList } from "../components/motion";

interface SuggestionProduct {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  image_url: string | null;
  kind: "product";
}
interface SuggestionShop {
  id: string;
  name: string;
  area: string | null;
  rating: string;
  rating_count: number;
  kind: "shop";
}
interface ProductHit {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  image_url: string | null;
  best_price_paise: number | null;
  shop_count: number;
}
interface Category {
  id: string;
  name: string;
  children?: Category[];
}

const RECENTS_KEY = "nego.search.recents";

function readRecents(): string[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    return raw ? (JSON.parse(raw) as string[]).slice(0, 8) : [];
  } catch {
    return [];
  }
}

export default function Search() {
  const { t, formatMoney } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<{ products: SuggestionProduct[]; shops: SuggestionShop[] } | null>(null);
  const [showSuggest, setShowSuggest] = useState(false);
  const [recents, setRecents] = useState<string[]>(readRecents);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [results, setResults] = useState<ProductHit[] | null>(null);
  const [trending, setTrending] = useState<ProductHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(async () => {
    setRefreshKey((key) => key + 1);
    await new Promise((resolve) => setTimeout(resolve, 450));
  }, []);

  useEffect(() => {
    api<Category[]>("/catalog/categories").then((rows) => setCategories(rows.flatMap((c) => [c, ...(c.children ?? [])]))).catch(() => setCategories([]));
  }, [refreshKey]);

  // Wave 7 (task 3.1): trending products shown when the search box is empty.
  useEffect(() => {
    api<{ items: ProductHit[] }>("/catalog/products?limit=8")
      .then((response) => setTrending(response.items))
      .catch(() => setTrending([]));
  }, [refreshKey]);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    if (!query.trim()) {
      setSuggestions(null);
      return;
    }
    debounce.current = setTimeout(() => {
      api<{ products: SuggestionProduct[]; shops: SuggestionShop[] }>(`/catalog/autosuggest?q=${encodeURIComponent(query.trim())}&limit=5`)
        .then((response) => {
          setSuggestions(response);
          setShowSuggest(true);
        })
        .catch(() => setSuggestions(null));
    }, 180);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [query]);

  const runSearch = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;
    setSubmitted(trimmed);
    setShowSuggest(false);
    setRecents((current) => {
      const next = [trimmed, ...current.filter((entry) => entry !== trimmed)].slice(0, 8);
      localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
      return next;
    });
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ q: trimmed, limit: "30" });
    if (categoryId) params.set("categoryId", categoryId);
    if (minPrice) params.set("minPricePaise", String(Math.round(Number(minPrice) * 100)));
    if (maxPrice) params.set("maxPricePaise", String(Math.round(Number(maxPrice) * 100)));
    api<{ items: ProductHit[] }>(`/catalog/products?${params.toString()}`)
      .then((response) => setResults(response.items))
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (submitted) runSearch(submitted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, minPrice, maxPrice, refreshKey]);

  return (
    <PullToRefresh onRefresh={refresh}>
    <div className="page">
      <div className="search search-page-search">
        <span className="search-icon" aria-hidden>⌕</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setShowSuggest(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter") runSearch(query);
          }}
          placeholder={t("searchPage.placeholder")}
          aria-label={t("searchPage.placeholder")}
          autoFocus
        />
        {query ? <button className="search-clear" onClick={() => { setQuery(""); setSubmitted(null); setResults(null); }} aria-label={t("searchPage.clear")}>×</button> : null}
      </div>

      {showSuggest && suggestions && (suggestions.products.length > 0 || suggestions.shops.length > 0) ? (
        <div className="suggest-box" role="listbox">
          {suggestions.shops.map((shop) => (
            <button key={`shop-${shop.id}`} className="suggest-row" onClick={() => navigate(`/shops/${shop.id}`)}>
              <span aria-hidden className="icon-inline"><Icon name="store" size={18} /></span>
              <span className="suggest-main"><strong>{shop.name}</strong><small>{shop.area ?? t("searchPage.nearby")} · <Icon name="star" size={10} className="icon-inline" /> {Number(shop.rating).toFixed(1)}</small></span>
              <span className="badge neutral">{t("searchPage.shop")}</span>
            </button>
          ))}
          {suggestions.products.map((product) => (
            <button key={`product-${product.id}`} className="suggest-row" onClick={() => runSearch(product.name)}>
              <span aria-hidden className="icon-inline"><Icon name="orders" size={18} /></span>
              <span className="suggest-main"><strong>{productName(product.name, product.brand)}</strong><small>{product.pack_size ?? product.unit}</small></span>
              <span className="badge neutral">{t("searchPage.product")}</span>
            </button>
          ))}
        </div>
      ) : null}

      {!submitted ? (
        <>
          {recents.length > 0 ? (
            <section className="section">
              <div className="section-head"><div><span className="section-eyebrow">{t("searchPage.recentEyebrow")}</span><h2>{t("searchPage.recentTitle")}</h2></div></div>
              <div className="chips">
                {recents.map((term) => (
                  <button key={term} className="chip" onClick={() => { setQuery(term); runSearch(term); }}><Icon name="clock" size={12} className="icon-inline" /> {term}</button>
                ))}
              </div>
            </section>
          ) : null}
          {trending && trending.length > 0 ? (
            <section className="section">
              <div className="section-head"><div><span className="section-eyebrow">{t("searchPage.trendingEyebrow")}</span><h2>{t("searchPage.trendingTitle")}</h2></div></div>
              <div className="chips">
                {trending.slice(0, 8).map((product) => (
                  <button key={product.id} className="chip" onClick={() => { const term = productName(product.name, product.brand); setQuery(term); runSearch(term); }}>
                    <Icon name="bolt" size={12} className="icon-inline" /> {productName(product.name, product.brand)}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          <Empty glyph="search" title={t("searchPage.emptyTitle")} hint={t("searchPage.emptyHint")} />
        </>
      ) : null}

      {submitted ? (
        <>
          <div className="chips">
            <select className="chip select" value={categoryId ?? ""} onChange={(event) => setCategoryId(event.target.value || null)} aria-label={t("searchPage.allCategories")}>
              <option value="">{t("searchPage.allCategories")}</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <input className="chip input" type="number" min="0" placeholder={t("searchPage.minPrice")} value={minPrice} onChange={(event) => setMinPrice(event.target.value)} aria-label={t("searchPage.minPriceAria")} />
            <input className="chip input" type="number" min="0" placeholder={t("searchPage.maxPrice")} value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} aria-label={t("searchPage.maxPriceAria")} />
          </div>
          <p className="small muted">{results ? t("searchPage.results", { count: results.length, query: submitted ?? "" }) : t("searchPage.searching", { query: submitted ?? "" })}</p>
          <SkeletonFade
            isLoaded={!loading}
            skeleton={<div className="shop-product-grid">{[0, 1, 2, 3].map((item) => <ProductCardSkeleton key={item} />)}</div>}
            content={
              <>
          {error ? <Empty glyph="alert" title={t("searchPage.failed")} hint={error} /> : null}
          {results && results.length === 0 ? <Empty glyph="search" title={t("searchPage.noMatches")} hint={t("searchPage.noMatchesHint")} /> : null}
          {results ? (
            <StaggeredList staggerMs={40} containerProps={{ className: "shop-product-grid" }}>
              {results.map((product) => (
                <div className="shop-card" key={product.id}>
                  <div className="shop-card-title">
                    <h3>{productName(product.name, product.brand)}</h3>
                    <div className="shop-meta">
                      <span>{product.pack_size ?? product.unit}</span>
                      {product.shop_count > 0 ? <span>{product.shop_count === 1 ? t("searchPage.oneShop") : t("searchPage.manyShops", { count: product.shop_count })}</span> : null}
                      {product.best_price_paise != null ? <span className="rating-pill">{t("searchPage.from", { amount: formatMoney(product.best_price_paise) })}</span> : null}
                    </div>
                  </div>
                </div>
              ))}
            </StaggeredList>
          ) : null}
              </>
            }
          />
        </>
      ) : null}
      <p className="small muted"><Link to="/">{t("searchPage.backHome")}</Link></p>
    </div>
    </PullToRefresh>
  );
}
