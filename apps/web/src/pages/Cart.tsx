import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { api, idempotencyKey } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { isDevBuild } from "../lib/config";
import { useI18n } from "../lib/i18n";
import { Empty, Field, Toast } from "../components/ui";
import { ProductImage } from "../components/ProductImage";
import { CheckoutDelivery, initialDeliverySelection, type DeliverySelection } from "../components/CheckoutDelivery";
import { SavedBaskets } from "../components/SavedBaskets";

interface Quote {
  itemsTotalPaise: number;
  deliveryFeePaise: number;
  platformFeePaise: number;
  taxPaise: number;
  totalPaise: number;
}

export default function CartPage() {
  const cart = useCart();
  const { token, user } = useAuth();
  const { t, formatMoney } = useI18n();
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliverySelection>(initialDeliverySelection);
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "UPI">("COD");
  const [placing, setPlacing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [riderAvail, setRiderAvail] = useState<number | null>(null);
  // wave 3 — coupon, tip, delivery slot and schedule
  const [couponCode, setCouponCode] = useState("");
  const [tipPaise, setTipPaise] = useState(0);
  const [slots, setSlots] = useState<{ id: string; start: string; end: string; remaining: number }[] | null>(null);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [scheduledFor, setScheduledFor] = useState("");

  useEffect(() => {
    if (!cart.shopId) { setSlots(null); return; }
    let cancelled = false;
    api<{ id: string; start: string; end: string; remaining: number }[]>(`/shops/${cart.shopId}/slots`)
      .then((response) => { if (!cancelled) { setSlots(response); setSlotId(response.length === 1 ? response[0].id : null); } })
      .catch(() => { if (!cancelled) setSlots([]); });
    return () => { cancelled = true; };
  }, [cart.shopId]);

  const minSchedule = new Date(Date.now() + 31 * 60_000);
  const minScheduleLocal = new Date(minSchedule.getTime() - minSchedule.getTimezoneOffset() * 60_000)
    .toISOString().slice(0, 16);

  useEffect(() => {
    if (!token || !cart.shopId) {
      setRiderAvail(null);
      return;
    }
    let cancelled = false;
    api<{ availableCount: number }>(`/discovery/riders/count?shopId=${cart.shopId}`, { token })
      .then((response) => { if (!cancelled) setRiderAvail(response.availableCount); })
      .catch(() => { if (!cancelled) setRiderAvail(null); });
    return () => { cancelled = true; };
  }, [token, cart.shopId]);

  useEffect(() => {
    setDelivery(initialDeliverySelection);
  }, [token]);

  useEffect(() => {
    if (!cart.shopId || cart.lines.length === 0) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    setQuote(null);
    setQuoteError(null);
    api<Quote>(`/shops/${cart.shopId}/quote`, {
      method: "POST",
      body: { items: cart.lines.map((line) => ({ shopProductId: line.shopProductId, quantity: line.quantity })) },
    })
      .then((response) => { if (!cancelled) setQuote(response); })
      .catch((cause: Error) => { if (!cancelled) setQuoteError(cause.message); });
    return () => { cancelled = true; };
  }, [cart.shopId, cart.lines]);

  async function checkout() {
    if (!cart.shopId || !token) return;
    setPlacing(true);
    setError(null);
    try {
      const order = await api<{ id: string; code: string }>("/orders/checkout", {
        method: "POST",
        token,
        idempotencyKey: idempotencyKey("checkout"),
        body: {
          shopId: cart.shopId,
          items: cart.lines.map((line) => ({ shopProductId: line.shopProductId, quantity: line.quantity })),
          addressId: delivery.addressId || undefined,
          recipient: delivery.recipient,
          paymentMethod,
          couponCode: couponCode.trim() || undefined,
          tipPaise,
          slotId: slots && slots.length > 0 ? slotId ?? undefined : undefined,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : undefined,
        },
      });
      cart.clear();
      setToast("Order placed");
      navigate(`/orders/${order.id}`);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPlacing(false);
    }
  }

  const savings = cart.lines.reduce((total, line) => total + Math.max(0, line.mrpPaise - line.pricePaise) * line.quantity, 0);

  if (cart.lines.length === 0) {
    return (
      <div className="page empty-cart-page">
        <div className="empty-cart-visual" aria-hidden><span><Icon name="cart" size={38} /></span><i><Icon name="sparkles" size={13} /></i><b><Icon name="plus" size={15} /></b></div>
        <div className="empty-cart-copy">
          <span className="section-eyebrow">{t("cart.emptyEyebrow")}</span>
          <h1>{t("cart.emptyTitle")}</h1>
          <p>{t("cart.emptyBody")}</p>
        </div>
        <div className="row wrap" style={{ justifyContent: "center" }}>
          <Link className="btn" to="/">{t("cart.explore")} <span>→</span></Link>
          <Link className="btn secondary" to="/bids/new">{t("cart.namePrice")}</Link>
        </div>
        <SavedBaskets />
      </div>
    );
  }

  return (
    <div className="page cart-page">
      <div className="checkout-heading">
        <div>
          <span className="section-eyebrow">{t("cart.eyebrow")}</span>
          <h1>{t("cart.review")}</h1>
          <p>{t("cart.itemsFrom", { count: cart.count ?? 0, shop: cart.shopName ?? "" })}</p>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="secure-pill"><Icon name="shield" size={13} className="icon-inline" /> {t("cart.stockReserved")}</span>
          {riderAvail !== null ? (
            <span className="secure-pill"><Icon name="scooter" size={13} className="icon-inline" /> {riderAvail > 0 ? t("cart.ridersAvailable", { count: riderAvail, shop: cart.shopName ?? "" }) : t("cart.noRiders")}</span>
          ) : null}
        </div>
      </div>

      <div className="checkout-steps" aria-label={t("cart.checkoutProgress")}>
        <span className="active"><b>1</b>{t("cart.steps.basket")}</span><i /><span className="active"><b>2</b>{t("cart.steps.details")}</span><i /><span><b>3</b>{t("cart.steps.track")}</span>
      </div>

      <div className="two-col checkout-grid">
        <div className="checkout-main">
          <section className="panel stack basket-panel">
            <div className="panel-title-row"><h2>{t("cart.items")}</h2><Link className="section-link" to={`/shops/${cart.shopId}`}>{t("cart.addMore")} <span>＋</span></Link></div>
            {savings > 0 ? <div className="savings-banner"><span><Icon name="sparkles" size={16} /></span><p>{t("cart.saving", { amount: formatMoney(savings) })}</p></div> : null}
            <AnimatePresence initial={false}>
              {cart.lines.map((line) => (
                <motion.div
                  className="product-row cart-line"
                  key={line.shopProductId}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -30, height: 0 }}
                >
                  <ProductImage src={line.imageUrl} alt={line.name} icon="bag" size={58} />
                  <div className="product-info">
                    <h4>{line.name}</h4>
                    <p>{line.packSize ?? line.unit} · {t("cart.each", { amount: formatMoney(line.pricePaise) })}</p>
                    <button className="remove-line" onClick={() => cart.setQuantity(line.shopProductId, 0)}>{t("cart.remove")}</button>
                  </div>
                  <div className="cart-line-end">
                    <div className="price-tag">{formatMoney(line.pricePaise * line.quantity)}</div>
                    <div className="qty">
                      <button onClick={() => cart.setQuantity(line.shopProductId, line.quantity - 1)} aria-label={t("cart.decrease", { name: line.name })}>−</button>
                      <span>{line.quantity}</span>
                      <button disabled={line.quantity >= line.stockQty} onClick={() => cart.setQuantity(line.shopProductId, line.quantity + 1)} aria-label={t("cart.increase", { name: line.name })}>+</button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </section>

          <section className="panel stack checkout-details">
            <div className="panel-title-row"><div><h2>{t("cart.deliveryDetails")}</h2><p className="panel-sub">{t("cart.deliveryPrompt")}</p></div><span className="detail-icon"><Icon name="pin" size={16} /></span></div>
            {token && user?.role === "CUSTOMER" ? (
              <CheckoutDelivery token={token} selfPhone={user.phone} onChange={setDelivery} />
            ) : (
              <p className="hint">{t("cart.signInAddress")}</p>
            )}

            <div className="divider" />
            <Field label={t("cart.paymentMethod")}>
              <div className="payment-options">
                <button className={paymentMethod === "COD" ? "selected" : ""} onClick={() => setPaymentMethod("COD")}>
                  <span><Icon name="wallet" size={20} /></span><strong>{t("cart.cash")}</strong><small>{t("cart.payOnDelivery")}</small>
                </button>
                <button className={paymentMethod === "UPI" ? "selected" : ""} onClick={() => setPaymentMethod("UPI")}>
                  <span><Icon name="device" size={20} /></span><strong>{t("cart.online")}</strong><small>{t("cart.onlineMethods")}</small>
                </button>
              </div>
            </Field>
            {paymentMethod === "UPI" ? (
              <p className="hint">
                {t("cart.razorpayHint")}
                {isDevBuild ? t("cart.demoGateway") : ""}
              </p>
            ) : null}

            <div className="divider" />
            <Field label={t("cart.couponCode")}>
              <div className="row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder={t("cart.couponPlaceholder")}
                  value={couponCode}
                  onChange={(event) => setCouponCode(event.target.value.toUpperCase())}
                  aria-label={t("cart.couponCode")}
                />
              </div>
            </Field>

            <Field label={t("cart.tip")}>
              <div className="chips">
                {[0, 2500, 5000, 10000].map((amount) => (
                  <button key={amount} className={`chip ${tipPaise === amount ? "active" : ""}`} onClick={() => setTipPaise(amount)}>
                    {amount === 0 ? t("cart.noTip") : formatMoney(amount)}
                  </button>
                ))}
              </div>
            </Field>

            {slots && slots.length > 0 ? (
              <Field label={t("cart.deliverySlot")}>
                <div className="chips">
                  {slots.map((slot) => (
                    <button
                      key={slot.id}
                      className={`chip ${slotId === slot.id ? "active" : ""}`}
                      disabled={slot.remaining === 0}
                      onClick={() => setSlotId(slot.id)}
                    >
                      {slot.start}–{slot.end}{slot.remaining === 0 ? ` (${t("cart.full")})` : ` · ${slot.remaining} ${t("cart.left")}`}
                    </button>
                  ))}
                </div>
              </Field>
            ) : null}

            <Field label={t("cart.schedule")}>
              <input
                className="input"
                type="datetime-local"
                min={minScheduleLocal}
                value={scheduledFor}
                onChange={(event) => setScheduledFor(event.target.value)}
                aria-label={t("cart.schedule")}
              />
              {scheduledFor ? <p className="hint">{t("cart.scheduleHint")}</p> : null}
            </Field>
          </section>
        </div>

        <aside className="panel stack bill-card">
          <div className="panel-title-row"><h2>{t("cart.billSummary")}</h2><span className="badge neutral">{t("cart.itemCount", { count: cart.count })}</span></div>
          {quoteError ? <p className="small error-text">{quoteError}</p> : null}
          {quote ? (
            <motion.div className="stack" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <div className="summary-row"><span>{t("cart.itemTotal")}</span><span>{formatMoney(quote.itemsTotalPaise)}</span></div>
              {savings > 0 ? <div className="summary-row savings-row"><span>{t("cart.productSavings")}</span><span>− {formatMoney(savings)}</span></div> : null}
              <div className="summary-row"><span>{t("cart.deliveryFee")}</span><span>{quote.deliveryFeePaise === 0 ? <b className="free-label">{t("cart.free")}</b> : formatMoney(quote.deliveryFeePaise)}</span></div>
              <div className="summary-row"><span>{t("cart.platformFee")}</span><span>{formatMoney(quote.platformFeePaise)}</span></div>
              <div className="summary-row"><span>{t("cart.taxes")}</span><span>{formatMoney(quote.taxPaise)}</span></div>
              {tipPaise > 0 ? <div className="summary-row"><span>{t("cart.riderTip")}</span><span>{formatMoney(tipPaise)}</span></div> : null}
              <div className="summary-row total"><span>{t("cart.toPay")}</span><span>{formatMoney(quote.totalPaise + tipPaise)}</span></div>
            </motion.div>
          ) : !quoteError ? (
            <div className="bill-loading"><span className="loading-spinner" /><p className="small muted">{t("cart.calculating")}</p></div>
          ) : null}
          {error ? <p className="small error-text">{error}</p> : null}
          <button className="btn block checkout-button" disabled={placing || !quote || !user || !delivery.ready || (slots !== null && slots.length > 0 && !slotId)} onClick={checkout}>
            <span>{placing ? t("cart.placing") : t("cart.placeOrder")}</span>
            {quote && !placing ? <strong>{formatMoney(quote.totalPaise)} →</strong> : null}
          </button>
          {!user ? <Link className="btn secondary block" to="/login">{t("cart.signInCheckout")}</Link> : null}
          <div className="checkout-assurance"><span><Icon name="lock" size={16} /></span><p><strong>{t("cart.assuranceTitle")}</strong><small>{t("cart.assuranceText")}</small></p></div>
        </aside>
      </div>
      <SavedBaskets />
      <Toast message={toast} />
    </div>
  );
}
