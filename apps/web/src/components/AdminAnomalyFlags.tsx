import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Icon, type IconName } from "./Icon";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { timeAgo } from "../lib/format";
import { haptic, StaggeredStack } from "./motion";

interface Flag {
  id: string;
  icon: IconName;
  title: string;
  detail: string;
  deepLink: string;
  severity: "critical" | "warning";
}

/**
 * Wave 7 (task 3.6): auto-detected operational flags computed client-side
 * from existing admin endpoints (no new APIs).
 */
export function AdminAnomalyFlags({ shopsPending }: { shopsPending: number }) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [flags, setFlags] = useState<Flag[] | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const cutoff = Date.now() - 30 * 60_000;
    Promise.all([
      api<Array<{ id: string; code: string; created_at: string; shop_name: string }>>("/admin/orders?status=OUT_FOR_DELIVERY", { token }).catch(() => []),
      api<Array<{ id: string; status: string; expires_at: string; offer_count: number }>>("/admin/requests", { token }).catch(() => []),
    ])
      .then(([outForDelivery, requests]) => {
        if (cancelled) return;
        const next: Flag[] = [];
        const stuck = outForDelivery.filter((row) => new Date(row.created_at).getTime() < cutoff);
        if (stuck.length > 0) {
          next.push({
            id: "stuck-deliveries",
            icon: "scooter",
            title: `${stuck.length} order${stuck.length === 1 ? "" : "s"} out for delivery >30 min`,
            detail: `Oldest: #${stuck[stuck.length - 1].code} · ${stuck[stuck.length - 1].shop_name} · ${timeAgo(stuck[stuck.length - 1].created_at)}`,
            deepLink: "/admin",
            severity: "critical",
          });
        }
        const stalled = requests.filter(
          (row) => row.offer_count === 0 && new Date(row.expires_at).getTime() > Date.now(),
        );
        if (stalled.length > 0) {
          next.push({
            id: "stalled-requests",
            icon: "bids",
            title: `${stalled.length} live price request${stalled.length === 1 ? "" : "s"} with no offers`,
            detail: "Shops may be offline — consider widening the radius",
            deepLink: "/admin",
            severity: "warning",
          });
        }
        if (shopsPending > 0) {
          next.push({
            id: "kyc-backlog",
            icon: "idCard",
            title: `KYC backlog: ${shopsPending} shop${shopsPending === 1 ? "" : "s"} pending review`,
            detail: "Pending shops cannot accept orders",
            deepLink: "/admin",
            severity: "warning",
          });
        }
        setFlags(next);
      });
    return () => { cancelled = true; };
  }, [token, shopsPending]);

  if (!flags || flags.length === 0) return null;

  return (
    <section className="panel stack" aria-label="Anomaly flags">
      <div className="section-head">
        <div>
          <span className="section-eyebrow">ATTENTION</span>
          <h2>Anomaly flags</h2>
        </div>
        <Icon name="alert" size={20} />
      </div>
      <StaggeredStack staggerMs={50} gap={8}>
        {flags.map((flag) => (
          <motion.button
            key={flag.id}
            className={`anomaly-flag ${flag.severity}`}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => { void haptic("selection"); navigate(flag.deepLink); }}
          >
            <span className="notification-icon" aria-hidden><Icon name={flag.icon} size={18} /></span>
            <span className="notification-copy">
              <strong>{flag.title}</strong>
              <span>{flag.detail}</span>
            </span>
            <Icon name="chevronRight" size={16} />
          </motion.button>
        ))}
      </StaggeredStack>
    </section>
  );
}
