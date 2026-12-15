import { useEffect, useRef, useState } from "react";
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
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dimension = fill ? "100%" : size;

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    // Cached same-origin images may already be complete before React attaches
    // handlers — show them immediately instead of flashing the shimmer.
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) setLoaded(true);
    // Wave 8 watchdog: a hung request (e.g. blocked CDN) must degrade to the
    // icon fallback instead of shimmering forever.
    const watchdog = window.setTimeout(() => {
      const current = imgRef.current;
      if (current?.complete && current.naturalWidth > 0) setLoaded(true);
      else setFailed(true);
    }, 8000);
    return () => window.clearTimeout(watchdog);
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

  // Eager loading keeps the watchdog honest: a lazy offscreen image has not
  // started a request yet and must never be marked failed just for being offscreen.
  return (
    <span
      className={`product-image-wrap ${fill ? "fill" : ""}`}
      style={{ width: dimension, height: dimension, borderRadius: fill ? "inherit" : 14 }}
    >
      {!loaded ? <span className="product-thumb product-image-skeleton skeleton" aria-hidden /> : null}
      <motion.img
        ref={imgRef}
        className="product-thumb product-image"
        style={{ width: "100%", height: "100%", borderRadius: "inherit" }}
        src={src}
        alt={alt}
        loading="eager"
        initial={false}
        animate={{ opacity: loaded ? 1 : 0, scale: loaded ? 1 : 0.96 }}
        transition={{ type: "spring", stiffness: 340, damping: 26 }}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </span>
  );
}
