import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { useI18n } from "../lib/i18n";
import { ProductImage } from "./ProductImage";
import type { IconName } from "./Icon";

interface ProductCardProps {
  name: string;
  pack: string;
  pricePaise: number | null;
  mrpPaise?: number | null;
  imageUrl?: string | null;
  icon?: IconName;
  eyebrow?: string;
  to?: string;
  action?: ReactNode;
  index?: number;
  productId?: string;
  /** Prefix shared-layout IDs when the same product appears in multiple rails. */
  layoutScope?: string;
}

/** Image-led product tile used by discovery rails and shop shelves. */
export function ProductCard({
  name,
  pack,
  pricePaise,
  mrpPaise,
  imageUrl,
  icon = "bag",
  eyebrow,
  to,
  action,
  index = 0,
  productId,
  layoutScope = "",
}: ProductCardProps) {
  const { t, formatMoney } = useI18n();
  const discount = mrpPaise && pricePaise && mrpPaise > pricePaise
    ? Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100)
    : 0;

  const media = (
    <>
      <motion.div layoutId={`${layoutScope}product-image-${productId}`} initial={false}>
        <ProductImage src={imageUrl} alt={name} icon={icon} fill />
      </motion.div>
      {discount > 0 ? <span className="product-badge new">{t("product.discount", { percent: discount })}</span> : null}
      {eyebrow ? <span className="product-badge product-badge-right">{eyebrow}</span> : null}
    </>
  );

  return (
    <motion.article
      className="product-card"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.045, 0.28), duration: 0.3 }}
      layout
    >
      {to ? <Link className="product-media" to={to} aria-label={name}>{media}</Link> : <div className="product-media">{media}</div>}
      <div className="product-card-copy">
        <p className="product-pack">{pack}</p>
        <motion.h4 layoutId={`${layoutScope}product-name-${productId}`} initial={false}>{name}</motion.h4>
      </div>
      <div className="product-card-bottom">
        <div className="price-tag">
          {pricePaise ? formatMoney(pricePaise) : t("product.priceOnRequest")}
          {mrpPaise && pricePaise && mrpPaise > pricePaise ? <s>{formatMoney(mrpPaise)}</s> : null}
        </div>
        {action}
      </div>
    </motion.article>
  );
}
