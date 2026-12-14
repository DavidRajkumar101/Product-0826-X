import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { motion } from "framer-motion";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { clockTime, rupees, statusLabel, timeAgo } from "../lib/format";
import { riderLegLabel } from "../lib/rider-leg";
import { useSocketEvent } from "../lib/socket";
import { Empty, Skeleton, StatusBadge, Toast } from "../components/ui";
import { OrderMap } from "../components/OrderMap";
import { OrderChat } from "../components/OrderChat";
import { PaymentPanel } from "../components/PaymentPanel";
import { OrderFeedback } from "../components/OrderFeedback";
import { PullToRefresh, SkeletonFade } from "../components/motion";

interface OrderSummary {
  id: string;
  code: string;
  shopName?: string;
  status: string;
  mode: string;
  shopId: string;
  totals: { totalPaise: number; itemsTotalPaise: number; deliveryFeePaise: number };
  payment: { method: string; status: string };
  placedAt: string;
}

export function OrdersList() {
  const { token, ready } = useAuth();
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);

  const load = useCallback(() => {
    if (!token) return;
    const version = ++requestVersion.current;
    setError(null);
    api<OrderSummary[]>("/orders", { token })
      .then((response) => {
        if (version !== requestVersion.current) return;
        setOrders(response);
        setError(null);
      })
      .catch((cause: Error) => {
        if (version === requestVersion.current) setError(cause.message);
      });
  }, [token]);

  useEffect(load, [load]);
  useSocketEvent(token, "order.updated", load);
  useSocketEvent(token, "order.confirmed", load);

  const refresh = useCallback(async () => {
    load();
    await new Promise((resolve) => setTimeout(resolve, 450));
  }, [load]);

  if (ready && !token) {
    return <Empty glyph="lock" title="Sign in to see your orders" hint="Your basket and history live with your number." />;
  }

  return (
    <PullToRefresh onRefresh={refresh}>
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="section-eyebrow">YOUR PURCHASES</span>
          <h1>Orders</h1>
          <p>Track deliveries, review receipts and manage your orders.</p>
        </div>
        <Link className="btn sm" to="/bids/new">+ New price request</Link>
      </div>
      <SkeletonFade
        isLoaded={orders !== null || error !== null}
        skeleton={<Skeleton height={96} />}
        content={
          <>
      {error ? <Empty glyph="alert" title="Could not load orders" hint={error} /> : null}
      {orders && orders.length === 0 ? (
        <Empty glyph="orders" title="No orders yet" hint="Start with a nearby shop or name your price." />
      ) : null}
      <div className="orders-list">
        {orders?.map((order, index) => (
          <motion.div key={order.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * 0.05, 0.25) }}>
            <Link className="list-card order-list-card" to={`/orders/${order.id}`}>
              <motion.div className="order-list-icon" aria-hidden layoutId={`order-avatar-${order.id}`} initial={false}>
                <Icon name="orders" size={20} />
              </motion.div>
              <div className="order-list-main">
                <div className="list-head">
                  <div>
                    <motion.h4 layoutId={`order-shop-${order.id}`} initial={false}>{order.shopName ?? "Neighbourhood order"}</motion.h4>
                    <p>{order.code} · {timeAgo(order.placedAt)} · {order.mode}</p>
                  </div>
                  <div className="order-list-price">
                    <StatusBadge status={order.status} label={statusLabel(order.status)} />
                    <strong>{rupees(order.totals.totalPaise)}</strong>
                  </div>
                </div>
                <div className="order-list-foot">
                  <span>{order.payment.method} · {order.payment.status.replaceAll("_", " ").toLowerCase()}</span>
                  <span>View order <b>→</b></span>
                </div>
              </div>
            </Link>
          </motion.div>
        ))}
      </div>
          </>
        }
      />
    </div>
    </PullToRefresh>
  );
}

interface OrderDetail {
  id: string;
  code: string;
  status: string;
  mode: string;
  shopId: string;
  totals: {
    itemsTotalPaise: number;
    deliveryFeePaise: number;
    platformFeePaise: number;
    taxPaise: number;
    totalPaise: number;
  };
  payment: { method: string; status: string };
  placedAt: string;
  shop: { id: string; name: string; area: string; lat: number; lng: number; phone: string | null } | null;
  address: { line1: string; line2?: string | null; area: string; city: string; pincode?: string | null; lat: number; lng: number; delivery_instructions?: string | null } | null;
  recipient: { name: string; phone: string } | null;
  items: {
    name_snapshot: string;
    quantity: number;
    unit_price_paise: number;
    line_total_paise: number;
  }[];
  timeline: { from_status: string | null; to_status: string; actor_role: string; created_at: string }[];
  delivery: { id: string; status: string; rider_id: string | null; payout_paise: number } | null;
  codeAccess: { pickup: boolean; delivery: boolean };
}

interface Tracking {
  rider: { display_name: string; vehicle_type: string; rating: number; lat: number | null; lng: number | null; job_status?: string } | null;
  trackingAvailable: boolean;
}



const FLOW = [
  "CONFIRMED",
  "SHOP_ACCEPTED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "RIDER_ASSIGNED",
  "PICKED_UP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "COMPLETED",
];

export function OrderDetailPage() {
  const { id = "" } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [routeInfo, setRouteInfo] = useState<{
    available: boolean;
    distanceM?: number;
    etaMinutes?: number;
    path?: { lat: number; lng: number }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const [code, setCode] = useState<{ kind: string; code: string } | null>(null);
  const [riderAvail, setRiderAvail] = useState<{ online: number; available: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    const version = ++requestVersion.current;
    setError(null);
    api<OrderDetail>(`/orders/${id}`, { token })
      .then((response) => {
        if (version !== requestVersion.current) return;
        setOrder(response);
        setError(null);
      })
      .catch((cause: Error) => {
        if (version === requestVersion.current) setError(cause.message);
      });
    api<Tracking>(`/orders/${id}/tracking`, { token })
      .then(setTracking)
      .catch(() => undefined);
    api<typeof routeInfo>(`/orders/${id}/route`, { token })
      .then(setRouteInfo)
      .catch(() => setRouteInfo({ available: false }));
  }, [id, token]);

  useEffect(load, [load]);

  useEffect(() => {
    if (!token || !order?.shop || order.delivery?.rider_id) {
      setRiderAvail(null);
      return;
    }
    let cancelled = false;
    api<{ onlineCount: number; availableCount: number }>(`/discovery/riders/count?shopId=${order.shop.id}`, { token })
      .then((response) => { if (!cancelled) setRiderAvail({ online: response.onlineCount, available: response.availableCount }); })
      .catch(() => { if (!cancelled) setRiderAvail(null); });
    return () => { cancelled = true; };
  }, [token, order?.shop?.id, order?.delivery?.rider_id, order?.status]);

  useSocketEvent(token, "order.updated", load);
  useSocketEvent(token, "order.picked_up", load);
  useSocketEvent(token, "order.out_for_delivery", load);
  useSocketEvent(token, "order.delivered", load);
  useSocketEvent(token, "rider.job.accepted", load);
  useSocketEvent(token, "rider.location.updated", (payload: { lat: number; lng: number }) => {
    setTracking((current) =>
      current?.rider
        ? { ...current, rider: { ...current.rider, lat: payload.lat, lng: payload.lng }, trackingAvailable: true }
        : current,
    );
  });

  async function reveal(kind: "delivery") {
    if (!token) return;
    setBusy(true);
    try {
      const response = await api<{ code: string }>(`/order-codes/${id}/${kind}/reveal`, {
        method: "POST",
        token,
      });
      setCode({ kind, code: response.code });
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!token) return;
    setBusy(true);
    try {
      await api(`/orders/${id}/cancel`, {
        method: "POST",
        token,
        body: { reason: "Changed my mind" },
      });
      setToast("Cancellation requested");
      load();
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const activeIndex = useMemo(() => {
    if (!order) return -1;
    const index = FLOW.indexOf(order.status);
    if (index >= 0) return index;
    if (order.status === "CANCELLED" || order.status === "CANCELLATION_REQUESTED") return -1;
    return 0;
  }, [order]);

  if (error) return <Empty glyph="alert" title="Order unavailable" hint={error} />;
  if (!order) return <div className="page"><Skeleton height={160} /></div>;

  const canCancel = ["CONFIRMED", "SHOP_ACCEPTED", "PREPARING"].includes(order.status);
  const canReorder = ["DELIVERED", "COMPLETED", "CANCELLED"].includes(order.status);

  // Wave 7 (task 3.3): slot suggestions for one-tap reorder.
  const [slotSuggestions, setSlotSuggestions] = useState<Array<{ id: string; start: string; end: string; remaining: number }> | null>(null);
  const [chosenSlot, setChosenSlot] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !canReorder || !order?.shopId) return;
    let cancelled = false;
    api<Array<{ id: string; start: string; end: string; remaining: number }>>(`/shops/${order.shopId}/slots`, { token })
      .then((rows) => { if (!cancelled) setSlotSuggestions(rows.filter((row) => row.remaining > 0)); })
      .catch(() => { if (!cancelled) setSlotSuggestions([]); });
    return () => { cancelled = true; };
  }, [token, canReorder, order?.shopId]);

  const lastHour = order ? new Date(order.placedAt).getHours() : null;

  async function reorder() {
    if (!token) return;
    setBusy(true);
    try {
      const created = await api<{ id: string }>(`/orders/${id}/reorder`, {
        token,
        method: "POST",
        body: chosenSlot ? { slotId: chosenSlot } : undefined,
      });
      navigate(`/orders/${created.id}`);
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const rider = tracking?.rider;
  const legLabel = riderLegLabel(order.delivery?.status) ?? riderLegLabel(rider?.job_status);

  return (
    <div className="page">
      <div className="row">
        <button className="btn ghost sm" onClick={() => navigate("/orders")}>
          ← Orders
        </button>
        <div className="spacer" />
        <span className="mono small muted">{order.code}</span>
      </div>

      <section className="panel stack">
        <div className="row wrap">
          <div style={{ flex: 1 }}>
            <motion.h2 layoutId={`order-shop-${order.id}`} initial={false}>{order.shop?.name ?? "Order"}</motion.h2>
            <p className="small muted">
              {order.shop?.area} · placed {clockTime(order.placedAt)}
            </p>
          </div>
          <StatusBadge status={order.status} label={statusLabel(order.status)} />
        </div>

        {!order.delivery?.rider_id && riderAvail ? (
          <p className="rider-avail-pill">
            <Icon name="scooter" size={13} className="icon-inline" /> {riderAvail.available > 0
              ? `${riderAvail.available} rider${riderAvail.available === 1 ? "" : "s"} available near this shop`
              : "No free riders right now — your order may take a little longer"}
          </p>
        ) : null}

        <OrderMap
          shop={order.shop ? { lat: Number(order.shop.lat), lng: Number(order.shop.lng), name: order.shop.name } : null}
          customer={order.address ? { lat: Number(order.address.lat), lng: Number(order.address.lng) } : null}
          rider={rider && rider.lat != null && rider.lng != null ? { lat: Number(rider.lat), lng: Number(rider.lng), name: rider.display_name } : null}
          route={routeInfo?.available ? routeInfo.path : null}
          distanceM={routeInfo?.available ? routeInfo.distanceM : undefined}
          etaMinutes={routeInfo?.available ? routeInfo.etaMinutes : undefined}
        />
        <p className="map-caption">
          <span className="icon-inline"><Icon name="shield" size={13} /></span>
          {legLabel
            ? `${legLabel} · live position from rider acceptance`
            : "Live position from rider acceptance · exact address visible only to order participants"}
        </p>

        {order.address || order.recipient ? (
          <div className="delivery-recipient-card">
            <span aria-hidden>⌖</span>
            <div>
              <strong>Deliver to {order.recipient?.name ?? "customer"}</strong>
              {order.recipient ? <small>{order.recipient.phone}</small> : null}
              {order.address ? (
                <p>{order.address.line1}{order.address.line2 ? `, ${order.address.line2}` : ""}, {order.address.area}, {order.address.city} {order.address.pincode}</p>
              ) : null}
              {order.address?.delivery_instructions ? <small>Instructions: {order.address.delivery_instructions}</small> : null}
            </div>
          </div>
        ) : null}

        {order.status === "COMPLETED" || order.status === "DELIVERED" ? null : (
          <div className="timeline">
            {FLOW.slice(0, 9).map((status, index) => (
              <div
                key={status}
                className={`tl-step ${index < activeIndex ? "done" : ""} ${index === activeIndex ? "current" : ""}`}
              >
                <div className="tl-rail">
                  <div className="tl-dot" />
                  {index < 8 ? <div className="tl-line" /> : null}
                </div>
                <div className="tl-body">
                  <strong>{statusLabel(status)}</strong>
                  {order.timeline.find((event) => event.to_status === status) ? (
                    <p>{clockTime(order.timeline.find((event) => event.to_status === status)!.created_at)}</p>
                  ) : (
                    <p className="muted">pending</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {order.status === "CANCELLED" ? (
          <div className="code-card" style={{ borderColor: "var(--danger)", background: "var(--danger-soft)" }}>
            <p>This order was cancelled. Any payment is refunded to source.</p>
          </div>
        ) : null}
      </section>

      {rider ? (
        <section className="panel stack">
          <h2 style={{ fontSize: 17 }}>Your rider</h2>
          <div className="row">
            <motion.div className="shop-avatar" layoutId={`rider-avatar-${order.id}`} initial={false}>
              <Icon name="scooter" size={20} />
            </motion.div>
            <div>
              <strong>{rider.display_name}</strong>
              <p className="small muted">
                {rider.vehicle_type} · <Icon name="star" size={11} className="icon-inline" /> {Number(rider.rating).toFixed(1)}
              </p>
            </div>
            <div className="spacer" />
            <span className="badge accent">{tracking?.trackingAvailable ? "On the way" : "Assigned"}</span>
          </div>
        </section>
      ) : null}

      <OrderChat orderId={id} peerName={rider?.display_name ?? "your rider"} />

      <PodPhoto orderId={id} token={token} />
      <OrderIssue orderId={id} token={token} status={order.status} onChanged={load} />

      {order.codeAccess.delivery && ["PICKED_UP", "OUT_FOR_DELIVERY"].includes(order.status) ? (
        <section className="panel stack">
          <h2 style={{ fontSize: 17 }}>Delivery code</h2>
          <p className="small muted">Share this with the rider at your door. It rotates each time you open it.</p>
          {code ? (
            <div className="code-card">
              <div className="code">{code.code}</div>
              <p>Read it out, then the rider closes the order.</p>
            </div>
          ) : (
            <button className="btn" disabled={busy} onClick={() => reveal("delivery")}>
              {busy ? "Fetching…" : "Show delivery code"}
            </button>
          )}
        </section>
      ) : null}

      <section className="panel stack">
        <h2 style={{ fontSize: 17 }}>Bill</h2>
        {order.items.map((item, index) => (
          <div className="summary-row" key={`${item.name_snapshot}-${index}`}>
            <span>
              {item.quantity} × {item.name_snapshot}
            </span>
            <span>{rupees(item.line_total_paise)}</span>
          </div>
        ))}
        <div className="divider" />
        <div className="summary-row">
          <span>Delivery</span>
          <span>{rupees(order.totals.deliveryFeePaise)}</span>
        </div>
        <div className="summary-row">
          <span>Platform fee</span>
          <span>{rupees(order.totals.platformFeePaise)}</span>
        </div>
        <div className="summary-row">
          <span>Taxes</span>
          <span>{rupees(order.totals.taxPaise)}</span>
        </div>
        <div className="summary-row total">
          <span>Total</span>
          <span>{rupees(order.totals.totalPaise)}</span>
        </div>
        <p className="hint">
          {order.payment.method === "COD" ? "Cash on delivery" : "UPI"} · {order.payment.status.replaceAll("_", " ").toLowerCase()}
        </p>
      </section>

      {["DELIVERED", "COMPLETED"].includes(order.status) ? <OrderFeedback orderId={id} /> : null}

      {order.status === "AWAITING_PAYMENT" ? (
        <PaymentPanel orderId={id} orderCode={order.code} totalPaise={order.totals.totalPaise} onPaid={load} onToast={setToast} />
      ) : null}

      <div className="row wrap">
        {canCancel ? (
          <button className="btn danger" disabled={busy} onClick={cancel}>
            Cancel order
          </button>
        ) : null}
        {canReorder ? (
          <>
            {slotSuggestions && slotSuggestions.length > 0 ? (
              <div className="chips" style={{ width: "100%" }} aria-label="Suggested delivery slots">
                <button
                  className={`chip ${chosenSlot === null ? "active" : ""}`}
                  onClick={() => setChosenSlot(null)}
                >
                  Earliest available
                </button>
                {lastHour !== null ? (
                  <button
                    className={`chip ${chosenSlot === "same-time" ? "active" : ""}`}
                    onClick={() => setChosenSlot("same-time")}
                  >
                    Same time as last order ({lastHour}:00–{lastHour + 1}:00)
                  </button>
                ) : null}
                {slotSuggestions.slice(0, 3).map((slot) => (
                  <button
                    key={slot.id}
                    className={`chip ${chosenSlot === slot.id ? "active" : ""}`}
                    onClick={() => setChosenSlot(slot.id)}
                  >
                    {new Date(slot.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · {slot.remaining} left
                  </button>
                ))}
              </div>
            ) : null}
            <button className="btn secondary" disabled={busy} onClick={reorder}>
              <Icon name="refresh" size={14} className="icon-inline" /> Reorder again
            </button>
          </>
        ) : null}
      </div>
      <Toast message={toast} />
    </div>
  );
}

interface IssueView {
  id: string;
  type: string;
  description: string;
  status: string;
  refundPaise: number;
  resolutionNote: string | null;
  createdAt: string;
}

function PodPhoto({ orderId, token }: { orderId: string; token: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    let objectUrl: string | null = null;
    api<Blob>(`/orders/${orderId}/pod`, { token, responseType: "blob" })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setUrl(null));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [orderId, token]);
  if (!url) return null;
  return (
    <section className="panel stack">
      <h2 style={{ fontSize: 17 }}>Proof of delivery</h2>
      <img src={url} alt="Photo taken by the rider at your door" className="pod-photo" />
      <p className="small muted">Photo captured by your rider at delivery. Visible only to order participants.</p>
    </section>
  );
}

const ISSUE_TYPES = ["DAMAGED", "MISSING", "LATE", "WRONG_ITEM", "OTHER"] as const;

function OrderIssue({
  orderId,
  token,
  status,
  onChanged,
}: {
  orderId: string;
  token: string | null;
  status: string;
  onChanged: () => void;
}) {
  const [issue, setIssue] = useState<IssueView | null | undefined>(undefined);
  const [formOpen, setFormOpen] = useState(false);
  const [type, setType] = useState<(typeof ISSUE_TYPES)[number]>("DAMAGED");
  const [description, setDescription] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    api<{ issue: IssueView | null }>(`/orders/${orderId}/issue`, { token })
      .then((response) => setIssue(response.issue))
      .catch(() => setIssue(null));
  }, [orderId, token]);

  useEffect(load, [load]);
  useSocketEvent(token, "issue.updated", load);

  const issuable = ["DELIVERED", "COMPLETED", "CANCELLED"].includes(status);
  if (!issuable) return null;

  const submit = async () => {
    if (!token || !description.trim()) return;
    setBusy(true);
    try {
      const response = await api<IssueView>(`/orders/${orderId}/issue`, {
        token,
        method: "POST",
        body: { type, description: description.trim() },
      });
      setIssue(response);
      setFormOpen(false);
      setDescription("");
      onChanged();
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel stack">
      <h2 style={{ fontSize: 17 }}>Something wrong?</h2>
      {issue ? (
        <div className="issue-card">
          <div className="row wrap">
            <strong>{issue.type.replaceAll("_", " ").toLowerCase()}</strong>
            <span className={`badge ${issue.status === "RESOLVED" ? "accent" : issue.status === "REJECTED" ? "neutral" : ""}`}>
              {issue.status.toLowerCase()}
            </span>
          </div>
          <p className="small">{issue.description}</p>
          {issue.status === "RESOLVED" && issue.refundPaise > 0 ? (
            <p className="small">Refund issued: <strong>{rupees(issue.refundPaise)}</strong>{issue.resolutionNote ? ` · ${issue.resolutionNote}` : ""}</p>
          ) : issue.resolutionNote ? (
            <p className="small muted">{issue.resolutionNote}</p>
          ) : null}
        </div>
      ) : formOpen ? (
        <div className="stack">
          <div className="chips">
            {ISSUE_TYPES.map((entry) => (
              <button key={entry} className={`chip ${type === entry ? "active" : ""}`} onClick={() => setType(entry)}>
                {entry.replaceAll("_", " ").toLowerCase()}
              </button>
            ))}
          </div>
          <textarea className="input" rows={3} placeholder="Describe the problem…" value={description} onChange={(event) => setDescription(event.target.value)} aria-label="Issue description" />
          <div className="row">
            <button className="btn" disabled={busy || !description.trim()} onClick={submit}>Submit issue</button>
            <button className="btn ghost" onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="row wrap">
          <p className="small muted" style={{ flex: 1 }}>Damaged, missing or late? Report it — the shop can issue a refund.</p>
          <button className="btn secondary sm" onClick={() => setFormOpen(true)}>Report an issue</button>
        </div>
      )}
      <Toast message={toast} />
    </section>
  );
}
