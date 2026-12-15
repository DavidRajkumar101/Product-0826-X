import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { productName } from "../lib/format";
import { ProductCard } from "./ProductCard";
import { Empty, ProductCardSkeleton } from "./ui";
import { StaggeredList, SkeletonFade } from "./motion";

interface ProductHit {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  best_price_paise: number | null;
  shop_count?: number;
  image_url: string | null;
}

export function ProductRail() {
  const [products, setProducts] = useState<ProductHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ items: ProductHit[] }>("/catalog/products?limit=12")
      .then((response) => setProducts(response.items))
      .catch((cause: Error) => setError(cause.message));
  }, []);

  return (
    <section className="section" id="fresh-picks">
      <div className="section-head">
        <div>
          <span className="section-eyebrow">CURATED NEAR YOU</span>
          <h2>Fresh picks</h2>
        </div>
        <Link className="section-link" to="/bids/new">Bid your price <span>→</span></Link>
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
            {error ? <Empty glyph="alert" title="Could not load products" hint={error} /> : null}
            <StaggeredList staggerMs={40} containerProps={{ className: "product-rail" }}>
              {products?.map((product, index) => {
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
                    action={<Link className="btn sm secondary" to={bidUrl}>Bid</Link>}
                  />
                );
              })}
            </StaggeredList>
          </>
        }
      />
    </section>
  );
}
