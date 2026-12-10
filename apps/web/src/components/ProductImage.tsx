import { useEffect, useState } from "react";
import { motion } from "framer-motion";

interface ProductImageProps {
  src: string | null | undefined;
  alt: string;
  emoji: string;
  size?: number;
}

/**
 * Product photo with a fixed box (no layout jump), shimmer while loading,
 * a spring fade-in, and an emoji fallback for missing/broken URLs.
 */
export function ProductImage({ src, alt, emoji, size = 44 }: ProductImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="product-thumb product-fallback" style={{ width: size, height: size }} aria-hidden>
        {emoji}
      </div>
    );
  }

  return (
    <span className="product-image-wrap" style={{ width: size, height: size }}>
      {!loaded ? <span className="product-thumb product-image-skeleton skeleton" aria-hidden /> : null}
      <motion.img
        className="product-thumb product-image"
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
