import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { haptic } from "./motion/Haptics";

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loader()
      .then((value) => {
        if (!cancelled) setData(value);
      })
      .catch((cause: Error) => {
        if (!cancelled) setError(cause.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  return { data, error, loading, reload, setData };
}

export function Money({ paise, className }: { paise: number | null | undefined; className?: string }) {
  const value = paise ?? 0;
  return <span className={className}>₹{(value / 100).toLocaleString("en-IN")}</span>;
}

export function StatusBadge({ status, label }: { status: string; label: string }) {
  const tone = ["CANCELLED", "EXPIRED", "REFUNDED", "FAILED"].includes(status)
    ? "danger"
    : ["READY_FOR_PICKUP", "PICKED_UP", "OUT_FOR_DELIVERY", "RIDER_ASSIGNED"].includes(status)
      ? "accent"
      : ["COMPLETED", "DELIVERED", "SELECTED"].includes(status)
        ? "default"
        : "neutral";
  return <span className={`badge ${tone === "default" ? "" : tone}`}>{label}</span>;
}

export function Empty({ glyph, title, hint }: { glyph: IconName; title: string; hint?: string }) {
  return (
    <motion.div
      className="empty"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div className="glyph" animate={{ y: [0, -3, 0] }} transition={{ duration: 2, repeat: Infinity }}>
        <Icon name={glyph} size={30} strokeWidth={1.5} />
      </motion.div>
      <strong>{title}</strong>
      {hint ? <p className="small">{hint}</p> : null}
    </motion.div>
  );
}

export function Skeleton({ height = 72 }: { height?: number }) {
  return <div className="skeleton" style={{ height }} />;
}

/** Wave 8: shaped placeholders that mirror the real card layouts. */
export function ProductCardSkeleton() {
  return (
    <div className="skeleton-card" aria-hidden>
      <div className="skeleton skeleton-card-media" />
      <div className="skeleton skeleton-line" style={{ width: "42%" }} />
      <div className="skeleton skeleton-line" style={{ width: "78%" }} />
      <div className="skeleton skeleton-line skeleton-line-sm" style={{ width: "56%" }} />
    </div>
  );
}

export function ShopCardSkeleton() {
  return (
    <div className="skeleton-card" aria-hidden>
      <div className="skeleton-card-row">
        <div className="skeleton skeleton-avatar" />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="skeleton skeleton-line" style={{ width: "62%" }} />
          <div className="skeleton skeleton-line skeleton-line-sm" style={{ width: "84%" }} />
        </div>
      </div>
      <div className="skeleton skeleton-line" style={{ width: "92%" }} />
      <div className="skeleton skeleton-line skeleton-line-sm" style={{ width: "48%" }} />
    </div>
  );
}

export function Toast({ message, tone }: { message: string | null; tone?: "success" | "error" }) {
  useEffect(() => {
    if (!message) return;
    if (tone === "success") void haptic("success");
    else if (tone === "error") void haptic("error");
    else void haptic("selection");
  }, [message, tone]);
  if (!message) return null;
  return <div className={`toast${tone ? ` toast-${tone}` : ""}`}>{message}</div>;
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}
