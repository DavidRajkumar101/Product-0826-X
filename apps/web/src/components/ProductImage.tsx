import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Icon, type IconName } from "./Icon";

interface ProductImageProps {
  src: string | null | undefined;
  alt: string;
  icon?: IconName;
  size?: number;
  fill?: boolean;
}

/**
 * Product photo with a fixed box (no layout jump), shimmer while loading,
 * a spring fade-in, and an SVG icon fallback for missing/broken URLs.
 */
export function ProductImage({ src, alt, icon = "bag", size = 44, fill = false }: ProductImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const dimension = fill ? "100%" : size;

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`product-thumb product-fallback ${fill ? "fill" : ""}`}
        style={{ width: dimension, height: dimension }}
        aria-hidden
      >
        <Icon name={icon} size={typeof dimension === "number" ? Math.round(dimension * 0.45) : 24} strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <span
      className={`product-image-wrap ${fill ? "fill" : ""}`}
      style={{ width: dimension, height: dimension, borderRadius: fill ? "inherit" : 14 }}
    >
      {!loaded ? <span className="product-thumb product-image-skeleton skeleton" aria-hidden /> : null}
      <motion.img
        className="product-thumb product-image"
        style={{ width: "100%", height: "100%", borderRadius: "inherit" }}
        src={src}
        alt={alt}
        loading="lazy"
        initial={false}
        animate={{ opacity: loaded ? 1 : 0, scale: loaded ? 1 : 0.96 }}
        transition={{ type: "spring", stiffness: 340, damping: 26 }}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </span>
  );
}
