import type { ReactNode } from "react";

/**
 * Glass panel with a subtle gradient border that lights up on hover.
 * Use for any container that should feel premium and tactile.
 */
export function PremiumCard({
  children,
  className,
  surf = false,
}: {
  children: ReactNode;
  className?: string;
  surf?: boolean;
}) {
  return (
    <section className={`premium-card ${surf ? "surf" : ""} ${className ?? ""}`}>
      {children}
    </section>
  );
}
