import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, idempotencyKey } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCart } from "../lib/cart";
import { rupees } from "../lib/format";
import { Empty, Field, Toast } from "../components/ui";
import { ProductImage } from "../components/ProductImage";

interface Quote {
  itemsTotalPaise: number;
  deliveryFeePaise: number;
  platformFeePaise: number;
  taxPaise: number;
  totalPaise: number;
}

interface Address {
  id: string;
  label: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
}

export default function CartPage() {
  const cart = useCart();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "UPI">("COD");
  const [placing, setPlacing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api<{ addresses: Address[] }>("/auth/me", { token })
      .then((me) => {
        setAddresses(me.addresses ?? []);
        if (me.addresses?.[0]) setAddressId(me.addresses[0].id);
      })
      .catch(() => undefined);
  }, [token]);

  useEffect(() => {
    if (!cart.shopId || cart.lines.length === 0) {
      setQuote(null);
      return;
    }
    api<Quote>(`/shops/${cart.shopId}/quote`, {
      method: "POST",
      body: { items: cart.lines.map((line) => ({ shopProductId: line.shopProductId, quantity: line.quantity })) },
    })
      .then((response) => {
        setQuote(response);
        setQuoteError(null);
      })
      .catch((cause: Error) => setQuoteError(cause.message));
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
          addressId: addressId || undefined,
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

  if (cart.lines.length === 0) {
    return (
      <div className="page">
        <Empty glyph="🛒" title="Your basket is empty" hint="Pick a nearby shop and add a few things." />
        <Link className="btn" to="/" style={{ justifySelf: "center" }}>
          Browse shops
        </Link>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="section-head">
        <h2>Review basket</h2>
        <p>{cart.shopName}</p>
      </div>

      <div className="two-col">
        <div>
          <div className="panel stack">
            {cart.lines.map((line) => (
              <div className="product-row" key={line.shopProductId}>
                <ProductImage src={line.imageUrl} alt={line.name} emoji="🛍️" />
                <div className="product-info">
                  <h4>{line.name}</h4>
                  <p>
                    {line.packSize ?? line.unit} · {rupees(line.pricePaise)} each
                  </p>
                </div>
                <div className="qty">
                  <button onClick={() => cart.setQuantity(line.shopProductId, line.quantity - 1)}>−</button>
                  <span>{line.quantity}</span>
                  <button
                    disabled={line.quantity >= line.stockQty}
                    onClick={() => cart.setQuantity(line.shopProductId, line.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                <div className="price-tag">{rupees(line.pricePaise * line.quantity)}</div>
              </div>
            ))}
          </div>

          <div className="panel stack" style={{ marginTop: 14 }}>
            <h2 style={{ fontSize: 17 }}>Delivery details</h2>
            {addresses.length === 0 ? (
              <p className="small muted">
                No saved address yet. Orders will use your default T. Nagar location.
              </p>
            ) : (
              <Field label="Deliver to">
                <select value={addressId} onChange={(event) => setAddressId(event.target.value)}>
                  {addresses.map((address) => (
                    <option key={address.id} value={address.id}>
                      {address.label} · {address.line1}, {address.area}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Payment">
              <select
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value as "COD" | "UPI")}
              >
                <option value="COD">Cash on delivery</option>
                <option value="UPI">UPI (stub: order awaits payment)</option>
              </select>
            </Field>
            {paymentMethod === "UPI" ? (
              <p className="hint">
                The gateway is a stub in this build. The order is created in AWAITING_PAYMENT and the
                shop is not notified until payment succeeds.
              </p>
            ) : null}
          </div>
        </div>

        <aside className="panel stack">
          <h2>Bill</h2>
          {quoteError ? <p className="small" style={{ color: "var(--danger)" }}>{quoteError}</p> : null}
          {quote ? (
            <>
              <div className="summary-row">
                <span>Items</span>
                <span>{rupees(quote.itemsTotalPaise)}</span>
              </div>
              <div className="summary-row">
                <span>Delivery</span>
                <span>{rupees(quote.deliveryFeePaise)}</span>
              </div>
              <div className="summary-row">
                <span>Platform fee</span>
                <span>{rupees(quote.platformFeePaise)}</span>
              </div>
              <div className="summary-row">
                <span>Taxes</span>
                <span>{rupees(quote.taxPaise)}</span>
              </div>
              <div className="summary-row total">
                <span>To pay</span>
                <span>{rupees(quote.totalPaise)}</span>
              </div>
            </>
          ) : (
            <p className="small muted">Calculating…</p>
          )}
          {error ? <p className="small" style={{ color: "var(--danger)" }}>{error}</p> : null}
          <button className="btn block" disabled={placing || !quote || !user} onClick={checkout}>
            {placing ? "Placing…" : "Place order"}
          </button>
          {!user ? (
            <Link className="btn secondary block" to="/login">
              Sign in
            </Link>
          ) : null}
          <p className="hint">Prices are locked when the shop accepts. Stock is reserved at checkout.</p>
        </aside>
      </div>
      <Toast message={toast} />
    </div>
  );
}
