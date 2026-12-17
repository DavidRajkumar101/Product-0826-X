import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icon } from "../components/Icon";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ApiError, api, idempotencyKey } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useLocation } from "../lib/location";
import { countdown, metres, productName, rupees, statusLabel, timeAgo } from "../lib/format";
import { useSocketEvent } from "../lib/socket";
import { Empty, Field, Section, Skeleton, StatusBadge, Toast } from "../components/ui";
import { CheckoutDelivery, initialDeliverySelection, type DeliverySelection } from "../components/CheckoutDelivery";
import { getAddresses, type Address } from "../lib/customer";
import {
  StaggeredList,
  StaggeredStack,
  Pulse,
  MorphSheet,
  Haptics,
  PullToRefresh,
  SkeletonFade,
} from "../components/motion";

interface ProductHit {
  id: string;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  best_price_paise: number | null;
  shop_count: number;
}

interface DraftLine {
  productId: string;
  name: string;
  brand: string | null;
  pack: string;
  quantity: number;
  targetRupees: string;
  marketPaise: number | null;
}

interface BidSummary {
  id: string;
  mode: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  offerCount: number;
  items: {
    id: string;
    name: string;
    quantity: number;
    target_unit_price_paise: number | null;
  }[];
}

export function BidsList() {
  const { token } = useAuth();
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(async () => {
    setRefreshKey((key) => key + 1);
    await new Promise((resolve) => setTimeout(resolve, 450));
  }, []);
  const { data, loading, error } = useAsyncBids(token, refreshKey);
  return (
    <PullToRefresh onRefresh={refresh}>
    <div className="page bids-page">
      <div className="section-head">
        <h2>Your price requests</h2>
        <Link className="btn sm" to="/bids/new">
          + New request
        </Link>
      </div>
      <SkeletonFade
        isLoaded={!loading}
        skeleton={<Skeleton height={90} />}
        content={
          <>
      {error ? <Empty glyph="alert" title="Could not load requests" hint={error} /> : null}
      {data && data.length === 0 ? (
        <Empty
          glyph="bids"
          title="No requests yet"
          hint="Post a basket with your target price and nearby shops will respond."
        />
      ) : null}
      <StaggeredStack staggerMs={40} gap={12}>
      {data?.map((request) => (
        <Link className="list-card" key={request.id} to={`/bids/${request.id}`}>
          <div className="list-head">
            <div>
              <h4>
                {request.items.length} item{request.items.length === 1 ? "" : "s"}
                {request.offerCount > 0
                  ? ` · ${request.offerCount} offer${request.offerCount === 1 ? "" : "s"}`
                  : ""}
              </h4>
              <p>
                {request.mode} · {timeAgo(request.createdAt)}
              </p>
            </div>
            <StatusBadge status={request.status} label={statusLabel(request.status)} />
          </div>
          <ul className="line-items">
            {request.items.slice(0, 3).map((item) => (
              <li key={item.id}>
                <span>
                  {item.quantity} × {item.name}
                </span>
                <span className="muted">
                  {item.target_unit_price_paise
                    ? `target ${rupees(item.target_unit_price_paise)}`
                    : "quote"}
                </span>
              </li>
            ))}
          </ul>
        </Link>
      ))}
      </StaggeredStack>
          </>
        }
      />
    </div>
    </PullToRefresh>
  );
}

function useAsyncBids(token: string | null, refreshKey = 0) {
  const [data, setData] = useState<BidSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<BidSummary[]>("/bids", { token })
      .then((response) => {
        if (!cancelled) {
          setData(response);
          setError(null);
        }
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
  }, [token, refreshKey]);

  return { data, error, loading };
}

export function NewBid() {
  const { token } = useAuth();
  const { location } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<"BID" | "QUOTE">("BID");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [notes, setNotes] = useState("");
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [addressId, setAddressId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAddresses(null);
    setAddressId("");
    setError(null);
    if (!token) return;
    const controller = new AbortController();
    getAddresses(token, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setAddresses(next);
        setAddressId((next.find((address) => address.isDefault) ?? next[0])?.id ?? "");
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    const productId = params.get("productId");
    const name = params.get("name");
    if (productId && name && lines.length === 0) {
      setLines([
        {
          productId,
          name,
          brand: null,
          pack: "",
          quantity: 1,
          targetRupees: "",
          marketPaise: null,
        },
      ]);
      api<{ items: ProductHit[] }>(`/catalog/products?q=${encodeURIComponent(name)}`)
        .then((response) =>
          setLines((current) =>
            current.map((line) =>
              line.productId === productId && response.items[0]
                ? {
                    ...line,
                    marketPaise: response.items[0].best_price_paise,
                    pack: response.items[0].pack_size ?? response.items[0].unit,
                  }
                : line,
            ),
          ),
        )
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api<{ items: ProductHit[] }>(`/catalog/products?q=${encodeURIComponent(query.trim())}&limit=12`)
        .then((response) => {
          if (!cancelled) setResults(response.items);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const targetTotalPaise = useMemo(
    () =>
      lines.reduce((total, line) => {
        const price = Math.round(Number(line.targetRupees || 0) * 100);
        return total + (Number.isFinite(price) ? price * line.quantity : 0);
      }, 0),
    [lines],
  );

  function addProduct(product: ProductHit) {
    if (lines.some((line) => line.productId === product.id)) return;
    setLines((current) => [
      ...current,
      {
        productId: product.id,
        name: product.name,
        brand: product.brand,
        pack: product.pack_size ?? product.unit,
        quantity: 1,
        targetRupees: product.best_price_paise ? (product.best_price_paise / 100).toFixed(0) : "",
        marketPaise: product.best_price_paise,
      },
    ]);
    setQuery("");
    setResults([]);
  }

  const selectedAddress = addresses?.find((address) => address.id === addressId);

  async function submit() {
    if (!token) {
      navigate("/login");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const request = await api<{ id: string }>("/bids", {
        method: "POST",
        token,
        idempotencyKey: idempotencyKey("bid"),
        body: {
          mode,
          notes: notes.trim() || undefined,
          addressId: selectedAddress?.id,
          lat: selectedAddress?.lat ?? location.lat,
          lng: selectedAddress?.lng ?? location.lng,
          items: lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            ...(mode === "BID" && line.targetRupees
              ? { targetUnitPricePaise: Math.round(Number(line.targetRupees) * 100) }
              : {}),
          })),
        },
      });
      navigate(`/bids/${request.id}`);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page bids-page">
      <div className="section-head">
        <h2>Name your price</h2>
        <p>Nearby shops reply in about 2 minutes</p>
      </div>

      <div className="tabs">
        <button className={mode === "BID" ? "active" : ""} onClick={() => setMode("BID")}>
          I have a target price
        </button>
        <button className={mode === "QUOTE" ? "active" : ""} onClick={() => setMode("QUOTE")}>
          Ask for a quote
        </button>
      </div>

      <div className="two-col">
        <div>
          <div className="panel stack">
            <h2 style={{ fontSize: 17 }}>Build your basket</h2>
            <div className="search" style={{ boxShadow: "none" }}>
              <span aria-hidden className="icon-inline"><Icon name="search" size={14} /></span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Add a product…"
              />
              {searching ? <span className="search-hint">…</span> : null}
            </div>
            {results.length > 0 ? (
              <div className="stack">
                {results.map((product) => (
                  <button
                    key={product.id}
                    className="product-row"
                    style={{ textAlign: "left", cursor: "pointer" }}
                    onClick={() => addProduct(product)}
                  >
                    <div className="product-info">
                      <h4>{productName(product.name, product.brand)}</h4>
                      <p>
                        {product.pack_size ?? product.unit} · from {rupees(product.best_price_paise)} ·{" "}
                        {product.shop_count} shop{product.shop_count === 1 ? "" : "s"}
                      </p>
                    </div>
                    <span className="badge">Add</span>
                  </button>
                ))}
              </div>
            ) : null}

            {lines.length === 0 ? (
              <p className="small muted">
                Add items above. You can set a target price per item; shops may accept it or counter.
              </p>
            ) : null}

            {lines.map((line, index) => (
              <div className="product-row" key={line.productId} style={{ flexWrap: "wrap" }}>
                <div className="product-info" style={{ flexBasis: 160 }}>
                  <h4>{line.name}</h4>
                  <p>
                    {line.pack || "pack"} · market {rupees(line.marketPaise)}
                  </p>
                </div>
                <div className="qty">
                  <button
                    onClick={() =>
                      setLines((current) =>
                        current.map((entry, i) =>
                          i === index
                            ? { ...entry, quantity: Math.max(1, entry.quantity - 1) }
                            : entry,
                        ),
                      )
                    }
                  >
                    −
                  </button>
                  <span>{line.quantity}</span>
                  <button
                    onClick={() =>
                      setLines((current) =>
                        current.map((entry, i) =>
                          i === index
                            ? { ...entry, quantity: Math.min(20, entry.quantity + 1) }
                            : entry,
                        ),
                      )
                    }
                  >
                    +
                  </button>
                </div>
                {mode === "BID" ? (
                  <label className="field" style={{ width: 110 }}>
                    <span className="hint">Target / unit</span>
                    <input
                      inputMode="decimal"
                      value={line.targetRupees}
                      onChange={(event) =>
                        setLines((current) =>
                          current.map((entry, i) =>
                            i === index ? { ...entry, targetRupees: event.target.value } : entry,
                          ),
                        )
                      }
                      placeholder="₹"
                    />
                  </label>
                ) : null}
                <button
                  className="icon-btn"
                  title="Remove"
                  onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}

            <Field label="Delivery address" hint="Offers and checkout will use this saved map pin.">
              {addresses && addresses.length > 0 ? (
                <select value={addressId} onChange={(event) => setAddressId(event.target.value)}>
                  {addresses.map((address) => (
                    <option key={address.id} value={address.id}>
                      {address.label} · {address.line1}, {address.area}
                    </option>
                  ))}
                </select>
              ) : addresses?.length === 0 ? (
                <Link className="btn secondary" to="/account">Add a delivery address</Link>
              ) : (
                <span className="hint">Loading saved addresses…</span>
              )}
            </Field>

            <Field
              label="Note for shops (optional)"
              hint="Ripeness, brand substitution, delivery instructions."
            >
              <textarea
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Any specific instructions?"
              />
            </Field>
            {error ? (
              <p className="small" style={{ color: "var(--danger)" }}>
                {error}
              </p>
            ) : null}
            <button
              className="btn block"
              disabled={lines.length === 0 || submitting || !selectedAddress || (mode === "BID" && targetTotalPaise === 0)}
              onClick={submit}
            >
              {submitting
                ? "Sending…"
                : mode === "BID"
                  ? "Send bid to nearby shops"
                  : "Request quotes"}
            </button>
          </div>
        </div>

        <aside className="panel stack">
          <h2>Basket</h2>
          <p className="small muted">
            {lines.length} item{lines.length === 1 ? "" : "s"}
            {mode === "BID" && targetTotalPaise > 0 ? ` · target ${rupees(targetTotalPaise)}` : ""}
          </p>
          <div className="divider" />
          <ul className="line-items">
            {lines.map((line) => (
              <li key={line.productId}>
                <span>
                  {line.quantity} × {line.name}
                </span>
                <span>
                  {mode === "BID" && line.targetRupees
                    ? rupees(Math.round(Number(line.targetRupees) * 100) * line.quantity)
                    : "quote"}
                </span>
              </li>
            ))}
          </ul>
          <p className="hint">
            Delivery fee, platform fee and taxes are added by each shop, so compare the landed total
            rather than the item price alone.
          </p>
        </aside>
      </div>
    </div>
  );
}

interface Offer {
  rank: number;
  score: number;
  factors: { price: number; distance: number; rating: number; eta: number };
  id: string;
  status: string;
  shop: { id: string; name: string; rating: number; area: string | null };
  distanceM: number;
  etaMinutes: number;
  note: string | null;
  expiresAt: string;
  breakdown: {
    itemsTotalPaise: number;
    deliveryFeePaise: number;
    platformFeePaise: number;
    taxPaise: number;
    totalPaise: number;
  };
  selection: { selectable: boolean; expired: boolean };
}

interface RequestDetail {
  id: string;
  mode: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  notes: string | null;
  items: {
    id: string;
    name: string;
    brand: string | null;
    quantity: number;
    target_unit_price_paise: number | null;
  }[];
  offers: Offer[];
}

const LIVE_STATUSES = ["SUBMITTED", "SHOPS_NOTIFIED", "OFFERS_RECEIVED", "SELECTION_PENDING"];

export function BidDetail() {
  const { id = "" } = useParams();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [delivery, setDelivery] = useState<DeliverySelection>(initialDeliverySelection);
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const checkoutAttempt = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setError(null);
    api<RequestDetail>(`/bids/${id}`, { token })
      .then((response) => {
        if (!cancelled) {
          setDetail(response);
          setError(null);
        }
      })
      .catch((cause: Error) => {
        if (!cancelled) setError(cause.message);
      });
    api<{ items: Offer[] }>(`/bids/${id}/offers`, { token })
      .then((response) => {
        if (!cancelled) setOffers(response.items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, token]);

  const refreshOffers = useMemo(
    () => async () => {
      if (!token) return;
      try {
        const [next, request] = await Promise.all([
          api<{ items: Offer[] }>(`/bids/${id}/offers`, { token }),
          api<RequestDetail>(`/bids/${id}`, { token }),
        ]);
        setOffers(next.items);
        setDetail(request);
        setError(null);
      } catch {
        /* transient */
      }
    },
    [id, token],
  );

  useSocketEvent(token, "bid.offer.created", () => {
    void refreshOffers();
  });

  useEffect(() => {
    if (!detail) return;
    const update = () => setSeconds(countdown(detail.expiresAt));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [detail]);

  // Poll as a fallback while the request is live so offers appear even if the
  // socket drops in the demo environment.
  useEffect(() => {
    if (!token || !detail) return;
    if (!LIVE_STATUSES.includes(detail.status)) return;
    const timer = window.setInterval(() => {
      void refreshOffers();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [token, detail, refreshOffers]);

  async function select(offer: Offer) {
    if (!token || !delivery.ready) {
      setActionError(delivery.error ?? "Choose a delivery address and recipient first.");
      return;
    }
    setSelecting(offer.id);
    setActionError(null);
    try {
      // Checkout performs selection, sibling invalidation, stock reservation and
      // order creation in one transaction. A separate select would strand the
      // request if shop/address validation or payment creation then failed.
      const body = {
        offerId: offer.id,
        addressId: delivery.addressId,
        recipient: delivery.recipient,
        paymentMethod: "COD" as const,
      };
      const fingerprint = JSON.stringify(body);
      if (checkoutAttempt.current?.fingerprint !== fingerprint) {
        checkoutAttempt.current = { fingerprint, key: idempotencyKey("offer-checkout") };
      }
      const order = await api<{ id: string }>("/orders/checkout", {
        method: "POST",
        token,
        idempotencyKey: checkoutAttempt.current.key,
        body,
      });
      setToast("Offer locked in");
      navigate(`/orders/${order.id}`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "offer_already_ordered" && typeof cause.details?.orderId === "string") {
        navigate(`/orders/${cause.details.orderId}`);
        return;
      }
      setActionError((cause as Error).message);
    } finally {
      setSelecting(null);
    }
  }

  const best = offers?.[0];

  return (
    <div className="page bids-page">
      <button className="btn ghost sm" style={{ width: "fit-content" }} onClick={() => navigate("/bids")}>
        ← All requests
      </button>

      {error ? <Empty glyph="alert" title="Something went wrong" hint={error} /> : null}
      {actionError ? <Empty glyph="alert" title="Offer could not be selected" hint={actionError} /> : null}
      {!detail && !error ? <Skeleton height={120} /> : null}

      {detail ? (
        <section className="panel stack">
          <div className="row wrap">
            <div style={{ flex: 1, minWidth: 200 }}>
              <h2>{detail.mode === "BID" ? "Your bid" : "Quote request"}</h2>
              <p className="small muted">
                {detail.createdAt ? timeAgo(detail.createdAt) : ""} · {detail.items.length} item
                {detail.items.length === 1 ? "" : "s"}
              </p>
            </div>
            <StatusBadge status={detail.status} label={statusLabel(detail.status)} />
            {LIVE_STATUSES.includes(detail.status) ? (
              <span className="timer">{formatCountdown(seconds)}</span>
            ) : null}
          </div>
          <ul className="line-items">
            {detail.items.map((item) => (
              <li key={item.id}>
                <span>
                  {item.quantity} × {productName(item.name, item.brand)}
                </span>
                <span className="muted">
                  {item.target_unit_price_paise
                    ? `target ${rupees(item.target_unit_price_paise)}`
                    : "awaiting quote"}
                </span>
              </li>
            ))}
          </ul>
          {detail.notes ? <p className="small muted">“{detail.notes}”</p> : null}
        </section>
      ) : null}

      {offers?.some((offer) => offer.selection.selectable) && token && user ? (
        <section className="panel stack">
          <div><span className="section-eyebrow">DELIVERY</span><h2>Where should this order go?</h2></div>
          <CheckoutDelivery token={token} selfPhone={user.phone} onChange={setDelivery} />
        </section>
      ) : null}

      <Section
        title="Offers"
        action={
          <span className="small muted">
            {offers?.length ?? 0} shop{offers?.length === 1 ? "" : "s"}
          </span>
        }
      >
        {!offers ? <Skeleton height={160} /> : null}
        {offers && offers.length === 0 ? (
          <Empty glyph="clock" title="Waiting for shops" hint="Offers usually arrive within two minutes." />
        ) : null}
        <StaggeredList staggerMs={40}>
          {offers?.map((offer, index) => {
            const isBest = best?.id === offer.id;
            const isLive = LIVE_STATUSES.includes(detail?.status ?? "");
            const [showCounter, setShowCounter] = useState(false);
            const counterRef = useRef<HTMLButtonElement>(null);
            
            const handleSelect = () => {
              Haptics.offerSelect();
              select(offer);
            };
            
            return (
              <motion.article
                className={`offer-card ${isBest ? "best" : ""}`}
                key={offer.id}
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04, type: "spring", stiffness: 340, damping: 26 }}
                whileHover={{ y: -2, boxShadow: "var(--shadow)" }}
              >
                <div className="offer-head">
                  <div>
                    <div className="row" style={{ gap: 8, alignItems: "center" }}>
                      <h3>{offer.shop.name}</h3>
                      {isBest && (
                        <motion.span
                          className="badge"
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{ delay: 0.2, type: "spring", stiffness: 340, damping: 26 }}
                        >
                          <Icon name="checkCircle" size={10} className="icon-inline" /> Best match
                        </motion.span>
                      )}
                      {isLive && offer.selection.selectable && (
                        <Pulse size={8} color="var(--ok)" />
                      )}
                      {offer.status === "COUNTERED" ? (
                        <span className="badge accent">Counter</span>
                      ) : null}
                      {offer.status === "ACCEPTED_AT_TARGET" ? (
                        <span className="badge">At your price</span>
                      ) : null}
                    </div>
                    <p className="offer-sub">
                      <Icon name="star" size={11} className="icon-inline" /> {offer.shop.rating.toFixed(1)} · {metres(offer.distanceM)} · {offer.etaMinutes} min
                      {offer.note ? ` · “${offer.note}”` : ""}
                    </p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <motion.div
                      className="offer-price"
                      initial={false}
                      whileHover={{ scale: 1.02 }}
                    >
                      {rupees(offer.breakdown.totalPaise)}
                    </motion.div>
                    <div className="offer-sub">landed total</div>
                  </div>
                </div>

                <div className="factor-grid">
                  <div className="factor">
                    <span>price</span>
                    <strong>{Math.round(offer.factors.price * 100)}</strong>
                  </div>
                  <div className="factor">
                    <span>distance</span>
                    <strong>{Math.round(offer.factors.distance * 100)}</strong>
                  </div>
                  <div className="factor">
                    <span>rating</span>
                    <strong>{Math.round(offer.factors.rating * 100)}</strong>
                  </div>
                  <div className="factor">
                    <span>speed</span>
                    <strong>{Math.round(offer.factors.eta * 100)}</strong>
                  </div>
                </div>

                <div className="summary-row">
                  <span>
                    Items {rupees(offer.breakdown.itemsTotalPaise)} · delivery{" "}
                    {rupees(offer.breakdown.deliveryFeePaise)} · fees{" "}
                    {rupees(offer.breakdown.platformFeePaise)} · tax{" "}
                    {rupees(offer.breakdown.taxPaise)}
                  </span>
                </div>

                <div className="row">
                  <span className="hint">
                    {offer.selection.expired
                      ? "Expired"
                      : `Valid ${formatCountdown(countdown(offer.expiresAt))}`}
                  </span>
                  <div className="spacer" />
                  <button
                    ref={counterRef}
                    className="btn"
                    disabled={!offer.selection.selectable || selecting !== null || seconds === 0 || !delivery.ready}
                    onClick={handleSelect}
                  >
                    {selecting === offer.id ? "Locking…" : "Choose & order"}
                  </button>
                  
                  {offer.selection.selectable && !offer.selection.expired && seconds > 0 && delivery.ready && (
                    <button
                      className="btn secondary"
                      style={{ marginLeft: 8 }}
                      onClick={() => setShowCounter(true)}
                    >
                      Counter
                    </button>
                  )}
                </div>
                
                <AnimatePresence>
                  {showCounter && (
                    <MorphSheet
                      isOpen={showCounter}
                      onClose={() => setShowCounter(false)}
                      fabRef={counterRef}
                    >
                      <div className="panel stack">
                        <h3>Counter offer for {offer.shop.name}</h3>
                        <p className="small muted">Name your total landed price. The shop will see your counter and can accept or counter again.</p>
                        <Field label="Your counter price (₹)">
                          <input
                            type="number"
                            step="0.5"
                            min={offer.breakdown.itemsTotalPaise / 100}
                            placeholder={rupees(offer.breakdown.totalPaise)}
                            onChange={(e) => console.log("counter:", e.target.value)}
                          />
                        </Field>
                        <Field label="Note (optional)">
                          <textarea rows={2} placeholder={'e.g., "Can you do this price if I add one more item?"'} />
                        </Field>
                        <div className="row">
                          <button className="btn secondary" onClick={() => setShowCounter(false)}>Cancel</button>
                          <button className="btn" disabled>
                            Send counter offer
                          </button>
                        </div>
                      </div>
                    </MorphSheet>
                  )}
                </AnimatePresence>
              </motion.article>
            );
          })}
        </StaggeredList>
      </Section>
      <Toast message={toast} />
    </div>
  );
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
