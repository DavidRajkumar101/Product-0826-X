import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { api, idempotencyKey } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { isDevBuild } from "../lib/config";
import { rupees } from "../lib/format";
import { Empty, Field, Toast } from "./ui";
import { ProductImage } from "./ProductImage";
import { CheckoutDelivery, initialDeliverySelection, type DeliverySelection } from "./CheckoutDelivery";

interface Quote {
  itemsTotalPaise: number;
  deliveryFeePaise: number;
  platformFeePaise: number;
  taxPaise: number;
  totalPaise: number;
}

export function CartSheetContent({ onClose }: { onClose: () => void }) {
  const cart = useCart();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliverySelection>(initialDeliverySelection);
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "UPI">("COD");
  const [placing, setPlacing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<"success" | "error" | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [riderAvail, setRiderAvail] = useState<number | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [tipPaise, setTipPaise] = useState(0);
  const [wallet, setWallet] = useState<{ balancePaise: number } | null>(null);
  const [useWallet, setUseWallet] = useState(false);
  const [slots, setSlots] = useState<{ id: string; start: string; end: string; remaining: number }[] | null>(null);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [scheduledFor, setScheduledFor] = useState("");

  useEffect(() => {
    if (!token) { setWallet(null); return; }
    api<{ balancePaise: number }>("/wallet", { token }).then(setWallet).catch(() => setWallet(null));
  }, [token]);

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
    api<Quote>(`/bids/quote`, {
      method: "POST",
      token,
      body: { shopId: cart.shopId, lines: cart.lines.map((l) => ({ productId: l.shopProductId, quantity: l.quantity })) },
    })
      .then((response) => { if (!cancelled) setQuote(response); })
      .catch(() => { if (!cancelled) setQuote(null); });
    return () => { cancelled = true; };
  }, [cart.lines, cart.shopId, token]);

  async function placeOrder() {
    if (!token) return;
    setPlacing(true);
    setError(null);
    try {
      const body = {
        lines: cart.lines.map((l) => ({ productId: l.shopProductId, quantity: l.quantity })),
        addressId: delivery.addressId,
        recipient: delivery.recipient,
        paymentMethod,
        tipPaise,
        couponCode: couponCode.trim() || undefined,
        useWallet,
        slotId,
        scheduledFor: scheduledFor || undefined,
      };
      const order = await api<{ id: string }>("/orders", {
        method: "POST",
        token,
        idempotencyKey: idempotencyKey("order"),
        body,
      });
      setToast("Order placed!");
      setToastTone("success");
      navigate(`/orders/${order.id}`);
      onClose();
    } catch (cause) {
      setError((cause as Error).message);
      setToast((cause as Error).message);
      setToastTone("error");
    } finally {
      setPlacing(false);
    }
  }

  if (!token) return null;

  const selfPhone = user?.phone ?? "";

  const subtotalPaise = cart.lines.reduce((sum, line) => sum + (line.pricePaise ?? 0) * line.quantity, 0);

  return (
    <div className="cart-sheet">
      <div className="cart-sheet-header">
        <motion.h2 initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 }}>
          Your Cart
        </motion.h2>
        <motion.button
          className="icon-btn sm"
          onClick={onClose}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
        >
          <Icon name="x" size={20} />
        </motion.button>
      </div>

      {cart.lines.length === 0 ? (
        <motion.div className="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <Icon name="cart" size={38} strokeWidth={1.5} />
          <strong>Your cart is empty</strong>
          <p className="small">Add items from a shop to get started.</p>
        </motion.div>
      ) : (
        <>
          <motion.div className="cart-lines" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }}>
            {cart.lines.map((line, index) => (
              <motion.div key={line.shopProductId} className="cart-line" layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 + 0.15 }}>
                <Link className="cart-line-media" to={`/shops/${cart.shopId}/products/${line.shopProductId}`} aria-label={line.name}>
                  <ProductImage src={line.imageUrl} alt={line.name} icon="bag" size={56} fill />
                </Link>
                <div className="cart-line-info">
                  <h4>{line.name}</h4>
                  <p className="product-pack">{line.packSize ?? line.unit}</p>
                </div>
                <div className="cart-line-qty">
                  <button
                    onClick={() => cart.setQuantity(line.shopProductId, Math.max(1, line.quantity - 1))}
                    aria-label={`Remove one ${line.name}`}
                  >−</button>
                  <span>{line.quantity}</span>
                  <button
                    onClick={() => {
                      const { quantity, ...lineWithoutQty } = line;
                      cart.add(cart.shopId ?? "", "", lineWithoutQty, quantity + 1);
                    }}
                    aria-label={`Add one ${line.name}`}
                  >+</button>
                </div>
                <div className="cart-line-price">
                  <strong>{rupees((line.pricePaise ?? 0) * line.quantity)}</strong>
                </div>
                <button
                  className="icon-btn sm"
                  onClick={() => cart.setQuantity(line.shopProductId, 0)}
                  aria-label={`Remove ${line.name}`}
                >
                  <Icon name="trash" size={16} />
                </button>
              </motion.div>
            ))}
          </motion.div>

          <motion.div className="cart-summary" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
            <div className="summary-row">
              <span>Subtotal</span>
              <strong>{rupees(subtotalPaise)}</strong>
            </div>
            {quote && (
              <>
                <div className="summary-row">
                  <span>Delivery</span>
                  <span>{rupees(quote.deliveryFeePaise)}</span>
                </div>
                <div className="summary-row">
                  <span>Platform fee</span>
                  <span>{rupees(quote.platformFeePaise)}</span>
                </div>
                <div className="summary-row">
                  <span>Tax</span>
                  <span>{rupees(quote.taxPaise)}</span>
                </div>
              </>
            )}

            <Field label="Tip (optional)">
              <div className="tip-input">
                <select value={tipPaise} onChange={(e) => setTipPaise(Number(e.target.value))}>
                  <option value={0}>No tip</option>
                  <option value={Math.round(subtotalPaise * 0.05)}>5% — {rupees(Math.round(subtotalPaise * 0.05))}</option>
                  <option value={Math.round(subtotalPaise * 0.1)}>10% — {rupees(Math.round(subtotalPaise * 0.1))}</option>
                  <option value={Math.round(subtotalPaise * 0.15)}>15% — {rupees(Math.round(subtotalPaise * 0.15))}</option>
                </select>
              </div>
            </Field>

            {wallet && wallet.balancePaise > 0 && (
              <Field label="Wallet">
                <label className="wallet-toggle">
                  <input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} />
                  <span>Use wallet balance ({rupees(wallet.balancePaise)})</span>
                </label>
              </Field>
            )}

            {couponCode.trim() ? (
              <div className="summary-row coupon-applied">
                <span>Coupon: {couponCode}</span>
                <button className="btn ghost sm" onClick={() => setCouponCode("")}><Icon name="x" size={14} /></button>
              </div>
            ) : (
              <Field label="Coupon code">
                <div className="coupon-input">
                  <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Enter code" />
                  <button className="btn sm" onClick={() => { if (couponCode.trim()) { /* apply coupon */ } }}>Apply</button>
                </div>
              </Field>
            )}

            <div className="summary-row total">
              <span>Total</span>
              <strong>{rupees((quote?.totalPaise ?? subtotalPaise) + tipPaise + (useWallet && wallet ? Math.min(wallet.balancePaise, (quote?.totalPaise ?? subtotalPaise) + tipPaise) : 0))}</strong>
            </div>
          </motion.div>

          <CheckoutDelivery token={token} selfPhone={selfPhone} onChange={setDelivery} />

          <Field label="Payment method">
            <div className="payment-options">
              <label>
                <input type="radio" name="payment" value="COD" checked={paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} />
                <span><Icon name="wallet" size={20} /> Cash on delivery</span>
              </label>
              <label>
                <input type="radio" name="payment" value="UPI" checked={paymentMethod === "UPI"} onChange={() => setPaymentMethod("UPI")} />
                <span><Icon name="device" size={20} /> UPI / Card / Net Banking</span>
              </label>
            </div>
          </Field>

          {slots && slots.length > 0 && (
            <Field label="Delivery slot">
              <div className="slot-options">
                {slots.map((slot) => (
                  <label key={slot.id}>
                    <input type="radio" name="slot" value={slot.id} checked={slotId === slot.id} onChange={() => setSlotId(slot.id)} />
                    <span>{slot.start} – {slot.end} <small>({slot.remaining} left)</small></span>
                  </label>
                ))}
              </div>
            </Field>
          )}

          <Field label="Schedule for later (optional)">
            <input
              type="datetime-local"
              min={minScheduleLocal}
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
            />
          </Field>

          {error ? <p className="small" style={{ color: "var(--danger)" }}>{error}</p> : null}
          {quoteError ? <p className="small" style={{ color: "var(--danger)" }}>{quoteError}</p> : null}

          <motion.button
            className="btn block cart-place-order"
            disabled={placing || !delivery.ready || cart.lines.length === 0}
            onClick={placeOrder}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            whileTap={{ scale: 0.98 }}
          >
            {placing ? (
              <>
                <span className="loading-spinner light" /> Placing order…
              </>
            ) : (
              `Place order · ${rupees((quote?.totalPaise ?? subtotalPaise) + tipPaise + (useWallet && wallet ? Math.min(wallet.balancePaise, (quote?.totalPaise ?? subtotalPaise) + tipPaise) : 0))}`
            )}
          </motion.button>
        </>
      )}
      <Toast message={toast} tone={toastTone} />
    </div>
  );
}