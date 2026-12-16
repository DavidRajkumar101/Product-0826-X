import { Link } from "react-router-dom";
import { productName } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { ProductCard } from "./ProductCard";
import { Empty, ProductCardSkeleton } from "./ui";
import { StaggeredList, SkeletonFade } from "./motion";

export interface ProductHit {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  best_price_paise: number | null;
  shop_count?: number;
  image_url: string | null;
}

export interface ProductRailProps {
  id: string;
  eyebrow: string;
  title: string;
  actionLabel: string;
  actionTo: string;
  products: ProductHit[] | null;
  error?: string | null;
  filter?: (product: ProductHit) => boolean;
  /** Curated rails are omitted on shared catalog failure instead of showing a second error/skeleton. */
  hideOnError?: boolean;
}

export function ProductRail({
  id,
  eyebrow,
  title,
  actionLabel,
  actionTo,
  products,
  error,
  filter,
  hideOnError = false,
}: ProductRailProps) {
  const { t } = useI18n();
  if (error && hideOnError) return null;
  const visibleProducts = products?.filter((product) => filter?.(product) ?? true) ?? null;
  if (visibleProducts && visibleProducts.length === 0) return null;

  return (
    <section className="section" id={id}>
      <div className="section-head">
        <div>
          <span className="section-eyebrow">{t(eyebrow)}</span>
          <h2>{t(title)}</h2>
        </div>
        <Link className="section-link" to={actionTo}>{t(actionLabel)} <span>→</span></Link>
      </div>
      <SkeletonFade
        isLoaded={Boolean(products || error)}
        skeleton={
          <div className="product-rail">
            {[0, 1, 2, 3].map((item) => <div className="rail-skeleton" key={item}><ProductCardSkeleton /></div>)}
          </div>
        }
        content={
          <>
            {error ? <Empty glyph="alert" title={t("error.products")} hint={error} /> : null}
            {visibleProducts && visibleProducts.length > 0 ? (
              <StaggeredList staggerMs={40} containerProps={{ className: "product-rail" }}>
                {visibleProducts.map((product, index) => {
                  const name = productName(product.name, product.brand);
                  const bidUrl = `/bids/new?productId=${product.id}&name=${encodeURIComponent(product.name)}`;
                  return (
                    <ProductCard
                      key={product.id}
                      name={name}
                      pack={product.pack_size ?? product.unit}
                      pricePaise={product.best_price_paise}
                      imageUrl={product.image_url}
                      eyebrow={product.shop_count ? `${product.shop_count} shops` : undefined}
                      to={bidUrl}
                      index={index}
                      productId={product.id}
                      layoutScope={`${id}:`}
                      action={<Link className="btn sm secondary" to={bidUrl}>{t("action.bid")}</Link>}
                    />
                  );
                })}
              </StaggeredList>
            ) : null}
          </>
        }
      />
    </section>
  );
}
