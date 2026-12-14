import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { compactRupees, rupees, statusLabel, timeAgo } from "../lib/format";
import { Empty, Skeleton, StatusBadge } from "../components/ui";
import { FeedbackModeration } from "../components/FeedbackModeration";
import { KycReview } from "../components/KycReview";
import { SupportInbox } from "../components/SupportInbox";
import { AdminAnomalyFlags } from "../components/AdminAnomalyFlags";

interface Dashboard {
  today: { orders: number; gmvPaise: number; offers: number };
  live: { openRequests: number; shopsApproved: number; shopsPending: number; ridersOnline: number };
  lifetime: { gmvPaise: number; platformMarginPaise: number; orderCount: number };
  config: Record<string, unknown>;
}

interface AdminOrder {
  id: string;
  code: string;
  status: string;
  mode: string;
  total_paise: number;
  payment_method: string;
  created_at: string;
  shop_name: string;
  customer_phone: string;
}

export default function Admin() {
  const { token } = useAuth();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api<Dashboard>("/admin/dashboard", { token })
      .then(setDashboard)
      .catch((cause: Error) => setError(cause.message));
    api<AdminOrder[]>("/admin/orders", { token })
      .then((response) => setOrders(response.slice(0, 12)))
      .catch(() => undefined);
  }, [token]);

  if (!token) return <Empty glyph="lock" title="Sign in as an operator" hint="Sign in with your mobile number to continue." />;
  if (error) return <Empty glyph="alert" title="Dashboard unavailable" hint={error} />;
  if (!dashboard) return <div className="page"><Skeleton height={160} /></div>;

  return (
    <div className="page">
      <div className="section-head">
        <h2>City ops</h2>
        <p>Chennai · T. Nagar cluster</p>
      </div>

      <section className="panel stack">
        <div className="kpi-grid">
          <div className="kpi">
            <span>GMV today</span>
            <strong>{compactRupees(dashboard.today.gmvPaise)}</strong>
            <small>{dashboard.today.orders} orders</small>
          </div>
          <div className="kpi">
            <span>Open bids</span>
            <strong>{dashboard.live.openRequests}</strong>
            <small>{dashboard.today.offers} offers today</small>
          </div>
          <div className="kpi">
            <span>Riders online</span>
            <strong>{dashboard.live.ridersOnline}</strong>
            <small>ready to dispatch</small>
          </div>
          <div className="kpi">
            <span>Platform margin</span>
            <strong>{compactRupees(dashboard.lifetime.platformMarginPaise)}</strong>
            <small>lifetime</small>
          </div>
        </div>
      </section>

      <section className="panel stack">
        <div className="row">
          <h2 style={{ fontSize: 17 }}>Marketplace health</h2>
          <div className="spacer" />
          <span className="badge">{dashboard.live.shopsApproved} shops live</span>
          {dashboard.live.shopsPending > 0 ? (
            <span className="badge accent">{dashboard.live.shopsPending} pending</span>
          ) : null}
        </div>
        <div className="summary-row">
          <span>Lifetime GMV</span>
          <strong>{rupees(dashboard.lifetime.gmvPaise)}</strong>
        </div>
        <div className="summary-row">
          <span>Lifetime orders</span>
          <strong>{dashboard.lifetime.orderCount}</strong>
        </div>
        <div className="divider" />
        <h3 style={{ fontSize: 14 }}>Live configuration</h3>
        <div className="pill-row">
          {Object.entries(dashboard.config).map(([key, value]) => (
            <span className="badge neutral" key={key}>
              {key}: {String(value)}
            </span>
          ))}
        </div>
      </section>

      <AdminAnomalyFlags shopsPending={dashboard.live.shopsPending} />

      <KycReview token={token} />

      <FeedbackModeration />

      <SupportInbox />

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Latest orders</h2>
        {!orders ? <Skeleton height={80} /> : null}
        {orders && orders.length === 0 ? <Empty glyph="receipt" title="No orders yet" /> : null}
        {orders?.map((order) => (
          <div className="summary-row" key={order.id}>
            <span>
              {order.code} · {order.shop_name} · {timeAgo(order.created_at)}
            </span>
            <span className="row" style={{ gap: 8 }}>
              <StatusBadge status={order.status} label={statusLabel(order.status)} />
              <strong>{rupees(order.total_paise)}</strong>
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
