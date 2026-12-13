import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { api, idempotencyKey } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { rupees } from "../lib/format";
import { Empty, Field, Toast } from "../components/ui";
import { ProductImage } from "../components/ProductImage";
import { CheckoutDelivery, initialDeliverySelection, type DeliverySelection } from "../components/CheckoutDelivery";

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
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliverySelection>(initialDeliverySelection);
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "UPI">("COD");
  const [placing, setPlacing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [riderAvail, setRiderAvail] = useState<number | null>(null);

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
        <div className="empty-cart-visual" aria-hidden><span>🛒</span><i>✦</i><b>＋</b></div>
        <div className="empty-cart-copy">
          <span className="section-eyebrow">YOUR BASKET</span>
          <h1>A little empty. A lot of possibility.</h1>
          <p>Discover everyday essentials from neighbourhood shops, or name your price for the whole basket.</p>
        </div>
        <div className="row wrap" style={{ justifyContent: "center" }}>
          <Link className="btn" to="/">Explore nearby shops <span>→</span></Link>
          <Link className="btn secondary" to="/bids/new">Name your price</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page cart-page">
      <div className="checkout-heading">
        <div>
          <span className="section-eyebrow">SECURE CHECKOUT</span>
          <h1>Review your basket</h1>
          <p>{cart.count} item{cart.count === 1 ? "" : "s"} from <strong>{cart.shopName}</strong></p>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="secure-pill">🛡️ Stock reserved at checkout</span>
          {riderAvail !== null ? (
            <span className="secure-pill">🛵 {riderAvail > 0 ? `${riderAvail} rider${riderAvail === 1 ? "" : "s"} available near ${cart.shopName}` : "No free riders near this shop right now"}</span>
          ) : null}
        </div>
      </div>

      <div className="checkout-steps" aria-label="Checkout progress">
        <span className="active"><b>1</b>Basket</span><i /><span className="active"><b>2</b>Details</span><i /><span><b>3</b>Track</span>
      </div>

      <div className="two-col checkout-grid">
        <div className="checkout-main">
          <section className="panel stack basket-panel">
            <div className="panel-title-row"><h2>Your items</h2><Link className="section-link" to={`/shops/${cart.shopId}`}>Add more <span>＋</span></Link></div>
            {savings > 0 ? <div className="savings-banner"><span>🎉</span><p>You’re saving <strong>{rupees(savings)}</strong> on this basket</p></div> : null}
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
                  <ProductImage src={line.imageUrl} alt={line.name} emoji="🛍️" size={58} />
                  <div className="product-info">
                    <h4>{line.name}</h4>
                    <p>{line.packSize ?? line.unit} · {rupees(line.pricePaise)} each</p>
                    <button className="remove-line" onClick={() => cart.setQuantity(line.shopProductId, 0)}>Remove</button>
                  </div>
                  <div className="cart-line-end">
                    <div className="price-tag">{rupees(line.pricePaise * line.quantity)}</div>
                    <div className="qty">
                      <button onClick={() => cart.setQuantity(line.shopProductId, line.quantity - 1)} aria-label={`Decrease ${line.name}`}>−</button>
                      <span>{line.quantity}</span>
                      <button disabled={line.quantity >= line.stockQty} onClick={() => cart.setQuantity(line.shopProductId, line.quantity + 1)} aria-label={`Increase ${line.name}`}>+</button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </section>

          <section className="panel stack checkout-details">
            <div className="panel-title-row"><div><h2>Delivery details</h2><p className="panel-sub">Where should your rider bring this?</p></div><span className="detail-icon">📍</span></div>
            {token && user?.role === "CUSTOMER" ? (
              <CheckoutDelivery token={token} selfPhone={user.phone} onChange={setDelivery} />
            ) : (
              <p className="hint">Sign in as a customer to choose a saved address and recipient.</p>
            )}

            <div className="divider" />
            <Field label="Payment method">
              <div className="payment-options">
                <button className={paymentMethod === "COD" ? "selected" : ""} onClick={() => setPaymentMethod("COD")}>
                  <span>💵</span><strong>Cash</strong><small>Pay on delivery</small>
                </button>
                <button className={paymentMethod === "UPI" ? "selected" : ""} onClick={() => setPaymentMethod("UPI")}>
                  <span>📱</span><strong>Online</strong><small>UPI, cards & more</small>
                </button>
              </div>
            </Field>
            {paymentMethod === "UPI" ? <p className="hint">Pay securely on the next screen with Razorpay. A demo gateway is available only in development.</p> : null}
          </section>
        </div>

        <aside className="panel stack bill-card">
          <div className="panel-title-row"><h2>Bill summary</h2><span className="badge neutral">{cart.count} items</span></div>
          {quoteError ? <p className="small error-text">{quoteError}</p> : null}
          {quote ? (
            <motion.div className="stack" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <div className="summary-row"><span>Item total</span><span>{rupees(quote.itemsTotalPaise)}</span></div>
              {savings > 0 ? <div className="summary-row savings-row"><span>Product savings</span><span>− {rupees(savings)}</span></div> : null}
              <div className="summary-row"><span>Delivery fee</span><span>{quote.deliveryFeePaise === 0 ? <b className="free-label">FREE</b> : rupees(quote.deliveryFeePaise)}</span></div>
              <div className="summary-row"><span>Platform fee</span><span>{rupees(quote.platformFeePaise)}</span></div>
              <div className="summary-row"><span>Taxes</span><span>{rupees(quote.taxPaise)}</span></div>
              <div className="summary-row total"><span>To pay</span><span>{rupees(quote.totalPaise)}</span></div>
            </motion.div>
          ) : !quoteError ? (
            <div className="bill-loading"><span className="loading-spinner" /><p className="small muted">Calculating your landed total…</p></div>
          ) : null}
          {error ? <p className="small error-text">{error}</p> : null}
          <button className="btn block checkout-button" disabled={placing || !quote || !user || !delivery.ready} onClick={checkout}>
            <span>{placing ? "Placing your order…" : "Place order"}</span>
            {quote && !placing ? <strong>{rupees(quote.totalPaise)} →</strong> : null}
          </button>
          {!user ? <Link className="btn secondary block" to="/login">Sign in to checkout</Link> : null}
          <div className="checkout-assurance"><span>🔒</span><p><strong>Simple, secure ordering</strong><small>Prices lock when the shop accepts. Stock is reserved atomically.</small></p></div>
        </aside>
      </div>
      <Toast message={toast} />
    </div>
  );
}
