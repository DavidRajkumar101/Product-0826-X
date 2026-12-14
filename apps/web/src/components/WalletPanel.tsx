import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { rupees } from "../lib/format";
import { Empty, Skeleton } from "./ui";

interface WalletView {
  balancePaise: number;
  transactions: { id: string; type: string; amountPaise: number; reason: string; createdAt: string }[];
}

export function WalletPanel() {
  const { token } = useAuth();
  const [wallet, setWallet] = useState<WalletView | null>(null);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [topupAmount, setTopupAmount] = useState(10000);

  const load = useCallback(() => {
    if (!token) return;
    api<WalletView>("/wallet", { token }).then(setWallet).catch((cause) => setError((cause as Error).message));
    api<{ referralCode: string | null }>("/auth/me", { token })
      .then((me) => setReferralCode(me.referralCode))
      .catch(() => undefined);
  }, [token]);

  useEffect(load, [load]);

  if (!token) return null;

  const topup = async () => {
    setError(null);
    try {
      await api("/wallet/topup", { token, method: "POST", body: { amountPaise: topupAmount } });
      load();
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  return (
    <section className="panel stack" aria-label="nego wallet">
      <div className="row wrap">
        <div>
          <h2 style={{ fontSize: 17 }}>nego wallet</h2>
          <p className="small muted">Refunds and referral bonuses land here instantly.</p>
        </div>
        <div className="spacer" />
        {wallet ? <span className="badge accent wallet-balance">{rupees(wallet.balancePaise)}</span> : null}
      </div>

      {referralCode ? (
        <div className="referral-card">
          <span className="small muted">Your referral code</span>
          <strong className="referral-code">{referralCode}</strong>
          <span className="small muted">Friends get ₹50 off their first order; you get ₹50 in wallet.</span>
        </div>
      ) : null}

      <div className="row wrap">
        <div className="chips">
          {[5000, 10000, 20000].map((amount) => (
            <button key={amount} className={`chip ${topupAmount === amount ? "active" : ""}`} onClick={() => setTopupAmount(amount)}>
              {rupees(amount)}
            </button>
          ))}
        </div>
        <button className="btn secondary sm" onClick={topup}>Add money</button>
      </div>
      {error ? <p className="small error-text">{error}</p> : null}

      {wallet === null ? <Skeleton height={60} /> : null}
      {wallet && wallet.transactions.length === 0 ? <Empty glyph="coin" title="No wallet activity yet" /> : null}
      <div className="stack">
        {wallet?.transactions.slice(0, 8).map((tx) => (
          <div className="summary-row" key={tx.id}>
            <span>{tx.reason.replaceAll("_", " ").toLowerCase()}</span>
            <strong className={tx.type === "CREDIT" ? "credit" : "debit"}>
              {tx.type === "CREDIT" ? "+" : "−"}{rupees(tx.amountPaise)}
            </strong>
          </div>
        ))}
      </div>
    </section>
  );
}
