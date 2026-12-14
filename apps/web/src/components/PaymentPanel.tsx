import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { motion } from "framer-motion";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { isDevBuild } from "../lib/config";
import { rupees } from "../lib/format";
import "./payment.css";

interface PaymentConfig {
  razorpayEnabled: boolean;
  demoMode: boolean;
}

interface RazorpayInitialization {
  provider: "razorpay";
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: "INR";
}

interface RazorpayCheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: unknown) => void) => void;
    };
  }
}

let checkoutScript: Promise<void> | null = null;
function loadRazorpayScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (checkoutScript) return checkoutScript;
  checkoutScript = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      checkoutScript = null;
      reject(new Error("Could not load Razorpay Checkout. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return checkoutScript;
}

export function PaymentPanel({
  orderId,
  orderCode,
  totalPaise,
  onPaid,
  onToast,
}: {
  orderId: string;
  orderCode: string;
  totalPaise: number;
  onPaid: () => void;
  onToast: (message: string) => void;
}) {
  const { token, user } = useAuth();
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    api<PaymentConfig>("/payments/config", { token })
      .then(setConfig)
      .catch((cause: Error) => setConfigError(cause.message));
  }, [token]);

  async function payDemo() {
    if (!token) return;
    setBusy(true);
    try {
      await api(`/orders/${orderId}/pay`, { method: "POST", token });
      onToast(isDevBuild ? "Demo payment confirmed" : "Payment confirmed");
      onPaid();
    } catch (cause) {
      onToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function payWithRazorpay() {
    if (!token) return;
    setBusy(true);
    try {
      const [initialization] = await Promise.all([
        api<RazorpayInitialization>(`/orders/${orderId}/payments/razorpay/order`, { method: "POST", token }),
        loadRazorpayScript(),
      ]);
      if (!window.Razorpay) throw new Error("Razorpay Checkout is unavailable");

      const checkout = new window.Razorpay({
        key: initialization.keyId,
        amount: initialization.amountPaise,
        currency: initialization.currency,
        name: "nego",
        description: `Order ${orderCode}`,
        order_id: initialization.razorpayOrderId,
        prefill: { contact: user?.phone ?? "" },
        notes: { nego_order_id: orderId, nego_order_code: orderCode },
        theme: { color: "#f9105e", backdrop_color: "#0a0e12" },
        modal: {
          escape: true,
          ondismiss: () => {
            setBusy(false);
            onToast("Payment window closed. Your order is still awaiting payment.");
          },
        },
        handler: async (response: RazorpayCheckoutResponse) => {
          try {
            await api(`/orders/${orderId}/payments/razorpay/verify`, {
              method: "POST",
              token,
              body: response,
            });
            onToast("Payment verified successfully");
            onPaid();
          } catch (cause) {
            onToast(`Payment needs attention: ${(cause as Error).message}`);
          } finally {
            setBusy(false);
          }
        },
      });
      checkout.on("payment.failed", () => {
        setBusy(false);
        onToast("Payment failed. No order confirmation was made—please try again.");
      });
      checkout.open();
    } catch (cause) {
      onToast((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <motion.section className="payment-panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="payment-panel-glow" aria-hidden />
      <div className="payment-panel-head">
        <span className="payment-panel-icon"><Icon name="card" size={22} /></span>
        <div><span className="section-eyebrow">PAYMENT PENDING</span><h2>Complete your payment</h2></div>
        <strong>{rupees(totalPaise)}</strong>
      </div>
      <p className="payment-panel-copy">Your items are reserved. The shop and rider are notified only after payment is verified.</p>
      <div className="payment-methods" aria-label="Supported online payment methods"><span>UPI</span><span>Cards</span><span>Net banking</span><span>Wallets</span></div>
      {configError ? <p className="payment-error">{configError}</p> : null}
      {!config && !configError ? <div className="payment-loading"><span className="loading-spinner" /> Checking secure payment options…</div> : null}
      {config?.razorpayEnabled ? (
        <button className="btn block payment-button" disabled={busy} onClick={payWithRazorpay}>
          {busy ? <><span className="loading-spinner light" /> Opening secure checkout…</> : <>Pay {rupees(totalPaise)} securely <span>→</span></>}
        </button>
      ) : config?.demoMode ? (
        <>
          <button className="btn accent block payment-button" disabled={busy} onClick={payDemo}>
            {busy ? "Confirming…" : `${isDevBuild ? "Confirm demo payment" : "Confirm payment"} · ${rupees(totalPaise)}`}
          </button>
          {isDevBuild ? <p className="demo-payment-note">Development gateway · no real money is charged</p> : null}
        </>
      ) : config ? (
        <div className="payment-unavailable">Online payments are not configured yet. Contact support or choose cash on delivery for a new order.</div>
      ) : null}
      <div className="payment-security"><span className="icon-inline"><Icon name="lock" size={14} /></span><p><strong>Server-verified payment</strong><small>Signature, amount, currency and capture status are checked before confirmation.</small></p></div>
    </motion.section>
  );
}
