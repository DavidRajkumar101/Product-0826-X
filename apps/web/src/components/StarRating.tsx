import { useState } from "react";
import { Icon } from "./Icon";
import { motion } from "framer-motion";

interface StarRatingProps {
  value: number;
  onChange?: (value: number) => void;
  label?: string;
  size?: "sm" | "lg";
}

/** Accessible five-star input/display used by all three marketplace roles. */
export function StarRating({ value, onChange, label = "Rating", size = "lg" }: StarRatingProps) {
  const [hovered, setHovered] = useState(0);
  const shown = hovered || value;
  const interactive = Boolean(onChange);

  return (
    <div
      className={`star-rating ${size === "sm" ? "small" : ""} ${interactive ? "interactive" : ""}`}
      role={interactive ? "radiogroup" : "img"}
      aria-label={`${label}: ${value} out of 5 stars`}
      onMouseLeave={() => setHovered(0)}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const content = (
          <motion.span
            whileTap={interactive ? { scale: 0.8 } : undefined}
            animate={{ scale: hovered === star ? 1.18 : 1 }}
            aria-hidden
          >
            {star <= shown ? <Icon name="star" size={24} /> : <Icon name="starOutline" size={24} />}
          </motion.span>
        );
        return interactive ? (
          <button
            type="button"
            key={star}
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            onMouseEnter={() => setHovered(star)}
            onFocus={() => setHovered(star)}
            onClick={() => onChange?.(star)}
          >
            {content}
          </button>
        ) : <span key={star}>{content}</span>;
      })}
    </div>
  );
}
