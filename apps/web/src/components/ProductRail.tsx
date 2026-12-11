import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { productName, rupees } from "../lib/format";
import { ProductImage } from "./ProductImage";
import { Empty, Skeleton } from "./ui";

interface ProductHit {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  best_price_paise: number | null;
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
    <section className="section">
      <div className="section-head">
        <h2>Fresh picks</h2>
        <Link className="link-quiet" to="/bids/new">
          Bid your price →
        </Link>
      </div>
      {error ? <Empty glyph="⚠️" title="Could not load products" hint={error} /> : null}
      {!products && !error ? (
        <div className="product-rail">
          <Skeleton height={170} />
          <Skeleton height={170} />
          <Skeleton height={170} />
        </div>
      ) : null}
      <div className="product-rail">
        {products?.map((product, index) => (
          <motion.div
            className="rail-card"
            key={product.id}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(index * 0.05, 0.3), duration: 0.25 }}
          >
            <ProductImage src={product.image_url} alt={productName(product.name, product.brand)} emoji="🛍️" size={84} />
            <h4>{productName(product.name, product.brand)}</h4>
            <p className="small muted">{product.pack_size ?? product.unit}</p>
            <div className="price-tag">
              {product.best_price_paise ? rupees(product.best_price_paise) : "—"}
            </div>
            <Link className="link-quiet" to={`/bids/new?productId=${product.id}&name=${encodeURIComponent(product.name)}`}>
              Bid →
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
