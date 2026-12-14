import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { countdown, productName, rupees, statusLabel, timeAgo } from "../lib/format";
import { riderLegLabel } from "../lib/rider-leg";
import { useSocketEvent } from "../lib/socket";
import { OrderMap } from "../components/OrderMap";
import { Empty, Field, Skeleton, StatusBadge, Toast } from "../components/ui";
import { FeedbackLauncher } from "../components/OrderFeedback";
import Inventory from "./Inventory";
import { MerchantOnboarding } from "../components/MerchantOnboarding";
import { MerchantAnalytics } from "../components/MerchantAnalytics";
import { KycStatusBadge } from "../components/KycDocumentUpload";
import { SkeletonFade, StaggeredStack } from "../components/motion";

interface ShopInfo {
  id: string;
  name: string;
  status: string;
  isOpen: boolean;
  address?: { area: string };
  area?: string;
}

interface MerchantRequest {
  id: string;
  mode: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  notes: string | null;
  distanceM?: number;
  items: {
    id: string;
    name: string;
    brand: string | null;
    unit: string;
    pack_size: string | null;
    quantity: number;
    target_unit_price_paise: number | null;
  }[];
  myOffer: { id: string; status: string } | null;
}

interface MerchantOrder {
  id: string;
  code: string;
  status: string;
  mode: string;
  totals: { totalPaise: number; itemsTotalPaise: number };
  payment: { method: string; status: string };
  placedAt: string;
}

const NEXT_STATUS: Record<string, { to: string; label: string } | undefined> = {
  CONFIRMED: { to: "SHOP_ACCEPTED", label: "Accept order" },
  SHOP_ACCEPTED: { to: "PREPARING", label: "Start packing" },
  PREPARING: { to: "READY_FOR_PICKUP", label: "Mark ready" },
};

export default function Merchant() {
  const { token, user } = useAuth();
  const [shops, setShops] = useState<ShopInfo[] | null>(null);
  const [tab, setTab] = useState<"setup" | "requests" | "orders" | "inventory" | "insights">("requests");
  const [requests, setRequests] = useState<MerchantRequest[] | null>(null);
  const [orders, setOrders] = useState<MerchantOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [shopNonce, setShopNonce] = useState(0);
  const [ridersAvail, setRidersAvail] = useState<number | null>(null);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const shop = shops?.[0];
  const approved = shop?.status.toUpperCase() === "APPROVED";
  const loadRequests = useCallback(() => {
    if (!token || !approved) return;
    const requestToken = token;
    api<MerchantRequest[]>("/merchant/bids", { token: requestToken })
      .then((response) => { if (tokenRef.current === requestToken) setRequests(response.filter(isOpen)); })
      .catch((cause: Error) => { if (tokenRef.current === requestToken) setError(cause.message); });
  }, [token, approved]);

  const loadOrders = useCallback(() => {
    if (!token || !approved) return;
    const requestToken = token;
    api<MerchantOrder[]>("/merchant/orders", { token: requestToken })
      .then((response) => { if (tokenRef.current === requestToken) setOrders(response); })
      .catch((cause: Error) => { if (tokenRef.current === requestToken) setError(cause.message); });
  }, [token, approved]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setShops(null);
    setRequests(null);
    setOrders(null);
    setError(null);
    api<ShopInfo[]>("/merchant/shops", { token })
      .then((next) => {
        if (cancelled) return;
        setShops(next);
        setTab(next[0]?.status === "APPROVED" ? "requests" : "setup");
      })
      .catch((cause: Error) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, [token, shopNonce]);

  useEffect(loadRequests, [loadRequests]);
  useEffect(loadOrders, [loadOrders]);

  useEffect(() => {
    if (!token || !approved || !shop) {
      setRidersAvail(null);
      return;
    }
    let cancelled = false;
    api<{ availableCount: number }>(`/discovery/riders/count?shopId=${shop.id}`, { token })
      .then((response) => { if (!cancelled) setRidersAvail(response.availableCount); })
      .catch(() => { if (!cancelled) setRidersAvail(null); });
    return () => { cancelled = true; };
  }, [token, approved, shop?.id]);

  useSocketEvent(token, "bid.request.created", loadRequests);
  useSocketEvent(token, "order.created", loadOrders);
  useSocketEvent(token, "order.updated", loadOrders);

  const live = requests?.length ?? 0;

  if (!token) return <Empty glyph="lock" title="Sign in as a merchant" hint="Sign in with your mobile number to continue." />;

  return (
    <div className="page">
      <section className="panel stack">
        <div className="row wrap">
          <div style={{ flex: 1 }}>
            <h2>{shop?.name ?? "Your shop"}</h2>
            <p className="small muted">
              {shop ? `${shop.address?.area ?? shop.area ?? ""} · ${shop.status.toLowerCase()}` : "Loading shop…"}
            </p>
          </div>
          <KycStatusBadge status={shop?.status ?? "DRAFT"} />
        </div>
        <div className="kpi-grid">
          <div className="kpi">
            <span>Live requests</span>
            <strong>{live}</strong>
            <small>respond within 2 min</small>
          </div>
          <div className="kpi">
            <span>Orders today</span>
            <strong>{orders?.length ?? 0}</strong>
            <small>across all states</small>
          </div>
          <div className="kpi">
            <span>Needs action</span>
            <strong>{orders?.filter((order) => NEXT_STATUS[order.status]).length ?? 0}</strong>
            <small>accept / pack / ready</small>
          </div>
          <div className="kpi">
            <span>Riders nearby</span>
            <strong>{ridersAvail ?? "—"}</strong>
            <small>free within 2 km of your shop</small>
          </div>
        </div>
      </section>

      <div className="tabs">
        <button className={tab === "setup" ? "active" : ""} onClick={() => setTab("setup")}>
          Shop setup
        </button>
        <button disabled={!approved} className={tab === "requests" ? "active" : ""} onClick={() => setTab("requests")}>
          Requests {live > 0 ? `(${live})` : ""}
        </button>
        <button disabled={!approved} className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}>
          Orders
        </button>
        <button className={tab === "inventory" ? "active" : ""} onClick={() => setTab("inventory")}>
          Inventory
        </button>
        <button disabled={!approved} className={tab === "insights" ? "active" : ""} onClick={() => setTab("insights")}>
          Insights
        </button>
      </div>

      {error ? <Empty glyph="alert" title="Could not load" hint={error} /> : null}

      {tab === "setup" ? (
        <MerchantOnboarding token={token} onShopChanged={() => setShopNonce((value) => value + 1)} />
      ) : tab === "requests" ? (
        <>
          <SkeletonFade
            isLoaded={requests !== null}
            skeleton={<Skeleton height={140} />}
            content={
              <>
          {requests && requests.length === 0 ? (
            <Empty glyph="inbox" title="No live requests" hint="New customer bids appear here with a two-minute clock." />
          ) : null}
          <StaggeredStack staggerMs={40} gap={12}>
            {requests?.map((request) => (
              <RequestCard key={request.id} request={request} onDone={() => { loadRequests(); loadOrders(); }} onToast={setToast} />
            ))}
          </StaggeredStack>
              </>
            }
          />
        </>
      ) : tab === "orders" ? (
        <>
          <SkeletonFade
            isLoaded={orders !== null}
            skeleton={<Skeleton height={100} />}
            content={
              <>
          {orders && orders.length === 0 ? (
            <Empty glyph="receipt" title="No orders yet" hint="Win a bid or receive a fixed-price order." />
          ) : null}
          <StaggeredStack staggerMs={40} gap={12}>
            {orders?.map((order) => (
              <OrderRow key={order.id} order={order} onDone={() => { loadOrders(); loadRequests(); }} onToast={setToast} />
            ))}
          </StaggeredStack>
              </>
            }
          />
        </>
      ) : tab === "insights" ? (
        <MerchantAnalytics />
      ) : (
        <Inventory />
      )}
      <Toast message={toast} />
    </div>
  );
}

function isOpen(request: MerchantRequest): boolean {
  return (
    ["SUBMITTED", "SHOPS_NOTIFIED", "OFFERS_RECEIVED", "SELECTION_PENDING"].includes(request.status) &&
    countdown(request.expiresAt) > 0
  );
}

function RequestCard({
  request,
  onDone,
  onToast,
}: {
  request: MerchantRequest;
  onDone: () => void;
  onToast: (message: string) => void;
}) {
  const { token } = useAuth();
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      request.items.map((item) => [
        item.id,
        item.target_unit_price_paise ? (item.target_unit_price_paise / 100).toFixed(0) : "",
      ]),
    ),
  );
  const [eta, setEta] = useState("15");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(() => countdown(request.expiresAt));

  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(countdown(request.expiresAt)), 1000);
    return () => window.clearInterval(timer);
  }, [request.expiresAt]);

  async function submit() {
    if (!token) return;
    setBusy(true);
    try {
      const result = await api<{ status: string }>(`/merchant/bids/${request.id}/offers`, {
        method: "POST",
        token,
        body: {
          lines: request.items.map((item) => ({
            requestItemId: item.id,
            unitPricePaise: Math.round(Number(prices[item.id] || 0) * 100),
          })),
          etaMinutes: Number(eta) || 15,
          note: note.trim() || undefined,
        },
      });
      onToast(result.status === "ACCEPTED_AT_TARGET" ? "Offer accepted at their price" : "Counter sent");
      onDone();
    } catch (cause) {
      onToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const total = request.items.reduce(
    (sum, item) => sum + Math.round(Number(prices[item.id] || 0) * 100) * item.quantity,
    0,
  );

  return (
    <article className="panel stack">
      <div className="row wrap">
        <div style={{ flex: 1 }}>
          <h3 style={{ fontSize: 16 }}>
            {request.items.length} item{request.items.length === 1 ? "" : "s"} · {request.mode}
          </h3>
          <p className="small muted">
            {timeAgo(request.createdAt)} ·{" "}
            {request.distanceM ? `${Math.round(request.distanceM)} m away` : "nearby"}
          </p>
        </div>
        <span className={`timer ${seconds < 30 ? "" : ""}`} style={{ color: seconds < 30 ? "var(--danger)" : undefined }}>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
        {request.myOffer ? <span className="badge accent">{statusLabel(request.myOffer.status)}</span> : null}
      </div>

      {request.notes ? <p className="small muted">“{request.notes}”</p> : null}

      <div className="stack">
        {request.items.map((item) => (
          <div className="product-row" key={item.id} style={{ flexWrap: "wrap" }}>
            <div className="product-info" style={{ flexBasis: 170 }}>
              <h4>{productName(item.name, item.brand)}</h4>
              <p>
                {item.quantity} × {item.pack_size ?? item.unit}
                {item.target_unit_price_paise ? ` · target ${rupees(item.target_unit_price_paise)}` : ""}
              </p>
            </div>
            <label className="field" style={{ width: 110 }}>
              <span className="hint">Your price / unit</span>
              <input
                inputMode="decimal"
                value={prices[item.id] ?? ""}
                onChange={(event) => setPrices((current) => ({ ...current, [item.id]: event.target.value }))}
                placeholder="₹"
              />
            </label>
            <div className="price-tag" style={{ marginLeft: "auto" }}>
              {rupees(Math.round(Number(prices[item.id] || 0) * 100) * item.quantity)}
            </div>
          </div>
        ))}
      </div>

      <div className="row wrap">
        <Field label="Ready in">
          <select value={eta} onChange={(event) => setEta(event.target.value)}>
            {["10", "15", "20", "25", "30"].map((value) => (
              <option key={value} value={value}>
                {value} min
              </option>
            ))}
          </select>
        </Field>
        <div className="field" style={{ flex: 1, minWidth: 180 }}>
          <label>Note (optional)</label>
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Packed fresh" />
        </div>
      </div>

      <div className="row">
        <span className="small muted">Offer subtotal {rupees(total)} (delivery & tax added by nego)</span>
        <div className="spacer" />
        <button className="btn" disabled={busy || seconds === 0} onClick={submit}>
          {busy ? "Sending…" : request.myOffer ? "Update offer" : "Send offer"}
        </button>
      </div>
    </article>
  );
}

function OrderRow({
  order,
  onDone,
  onToast,
}: {
  order: MerchantOrder;
  onDone: () => void;
  onToast: (message: string) => void;
}) {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [pickupCode, setPickupCode] = useState<string | null>(null);
  const [tracking, setTracking] = useState<{
    order: {
      shop: { lat: number; lng: number; name: string } | null;
      address: { lat: number; lng: number } | null;
    };
    rider: { display_name: string; lat: number | null; lng: number | null; job_status?: string } | null;
  } | null>(null);

  const loadTracking = useCallback(() => {
    if (!token) return;
    const requestToken = token;
    api<NonNullable<typeof tracking>>(`/orders/${order.id}/tracking`, { token: requestToken })
      .then((response) => { if (token === requestToken) setTracking(response); })
      .catch(() => undefined);
  }, [token, order.id]);

  useEffect(loadTracking, [loadTracking]);
  useSocketEvent(token, "rider.location.updated", loadTracking);

  const rider = tracking?.rider;
  const riderPin = rider && rider.lat != null && rider.lng != null
    ? { lat: Number(rider.lat), lng: Number(rider.lng), name: rider.display_name }
    : null;
  const leg = riderLegLabel(rider?.job_status);

  async function advance(to: string) {
    if (!token) return;
    setBusy(true);
    try {
      await api(`/merchant/orders/${order.id}/status`, { method: "PATCH", token, body: { status: to } });
      onDone();
    } catch (cause) {
      onToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reveal() {
    if (!token) return;
    try {
      const response = await api<{ code: string }>(`/order-codes/${order.id}/pickup/reveal`, {
        method: "POST",
        token,
      });
      setPickupCode(response.code);
    } catch (cause) {
      onToast((cause as Error).message);
    }
  }

  const next = NEXT_STATUS[order.status];

  return (
    <div className="list-card">
      <div className="list-head">
        <div>
          <h4>
            {order.code} · {rupees(order.totals.totalPaise)}
          </h4>
          <p>
            {timeAgo(order.placedAt)} · {order.mode} · {order.payment.method}
          </p>
        </div>
        <StatusBadge status={order.status} label={statusLabel(order.status)} />
      </div>
      <div className="row wrap">
        {next ? (
          <button className="btn sm" disabled={busy} onClick={() => advance(next.to)}>
            {next.label}
          </button>
        ) : null}
        {order.status === "CANCELLATION_REQUESTED" ? (
          <button className="btn sm danger" disabled={busy} onClick={() => advance("CANCELLED")}>
            Approve cancellation
          </button>
        ) : null}
        {["READY_FOR_PICKUP", "RIDER_ASSIGNED"].includes(order.status) ? (
          <button className="btn sm secondary" onClick={reveal}>
            {pickupCode ? `Pickup code ${pickupCode}` : "Show pickup code"}
          </button>
        ) : null}
        <div className="spacer" />
      </div>
      {leg ? <p className="small muted" style={{ marginTop: 4 }}><Icon name="scooter" size={12} className="icon-inline" /> {leg}</p> : null}
      {riderPin ? (
        <div style={{ marginTop: 8 }}>
          <OrderMap
            shop={tracking?.order.shop ? { lat: Number(tracking.order.shop.lat), lng: Number(tracking.order.shop.lng), name: tracking.order.shop.name } : null}
            customer={tracking?.order.address ? { lat: Number(tracking.order.address.lat), lng: Number(tracking.order.address.lng) } : null}
            rider={riderPin}
            route={null}
          />
          <p className="map-caption"><span className="icon-inline"><Icon name="shield" size={12} /></span> Live rider position · visible to order participants</p>
        </div>
      ) : null}
      {["DELIVERED", "COMPLETED"].includes(order.status) ? <FeedbackLauncher orderId={order.id} /> : null}
    </div>
  );
}
