import { useCallback, useEffect, useState } from "react";
import { Icon } from "./Icon";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { rupees } from "../lib/format";
import { Empty, Skeleton } from "./ui";

interface Analytics {
  lifetime: { orders: number; gmvPaise: number; distinctCustomers: number; rating: number; ratingCount: number };
  daily: { day: string; orders: number; gmvPaise: number; avgPrepMinutes: number | null }[];
  topProducts: { name: string; quantity: number; revenuePaise: number }[];
}

interface Slot {
  id: string;
  startMinute: number;
  endMinute: number;
  capacity: number;
  active: boolean;
  createdAt: string;
}

const label = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function MerchantAnalytics() {
  const { token } = useAuth();
  const [data, setData] = useState<Analytics | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [start, setStart] = useState(540);
  const [end, setEnd] = useState(600);
  const [capacity, setCapacity] = useState(5);

  const load = useCallback(() => {
    if (!token) return;
    api<Analytics>("/merchant/analytics", { token }).then(setData).catch((cause) => setError((cause as Error).message));
    api<Slot[]>("/merchant/slots", { token }).then(setSlots).catch(() => setSlots([]));
  }, [token]);

  useEffect(load, [load]);

  const createSlot = async () => {
    await createSlotWith(start, end, capacity);
  };

  const createSlotWith = async (startMinute: number, endMinute: number, capacityValue: number) => {
    if (!token) return;
    setError(null);
    try {
      await api("/merchant/slots", { token, method: "POST", body: { startMinute, endMinute, capacity: capacityValue } });
      load();
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  const toggleSlot = async (slot: Slot) => {
    if (!token) return;
    try {
      await api(`/merchant/slots/${slot.id}`, { token, method: "PATCH", body: { active: !slot.active } });
      load();
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  const maxDaily = Math.max(1, ...(data?.daily ?? []).map((row) => row.gmvPaise));

  return (
    <>
      <section className="panel stack" aria-label="Shop analytics">
        <div className="row wrap">
          <div>
            <h2 style={{ fontSize: 17 }}>Shop insights</h2>
            <p className="small muted">Last 14 days of orders, revenue and prep time.</p>
          </div>
        </div>
        {!data ? <Skeleton height={120} /> : null}
        {data ? (
          <>
            <div className="wallet-stats">
              <div><strong>{rupees(data.lifetime.gmvPaise)}</strong><small>lifetime GMV · {data.lifetime.orders} orders</small></div>
              <div><strong>{data.lifetime.distinctCustomers}</strong><small>unique customers</small></div>
              <div><strong><Icon name="star" size={13} className="icon-inline" /> {data.lifetime.rating.toFixed(1)}</strong><small>{data.lifetime.ratingCount} ratings</small></div>
            </div>
            <div className="stack">
              {data.daily.length === 0 ? <Empty glyph="chart" title="No orders in the last 14 days" /> : null}
              {data.daily.map((row) => (
                <div key={row.day} className="summary-row">
                  <span>{row.day} · {row.orders} order{row.orders === 1 ? "" : "s"}{row.avgPrepMinutes !== null ? ` · ${Math.round(row.avgPrepMinutes)} min prep` : ""}</span>
                  <strong>{rupees(row.gmvPaise)}</strong>
                  <span className="bar-track" aria-hidden><i style={{ width: `${Math.round((row.gmvPaise / maxDaily) * 100)}%` }} /></span>
                </div>
              ))}
            </div>
            {data.topProducts.length > 0 ? (
              <>
                <div className="divider" />
                <h3 style={{ fontSize: 14 }}>Top products (14 days)</h3>
                {data.topProducts.map((product) => (
                  <div className="summary-row" key={product.name}>
                    <span>{product.name} · {product.quantity} sold</span>
                    <strong>{rupees(product.revenuePaise)}</strong>
                  </div>
                ))}
              </>
            ) : null}
          </>
        ) : null}
      </section>

      <section className="panel stack" aria-label="Delivery slots">
        <div className="row wrap">
          <div>
            <h2 style={{ fontSize: 17 }}>Delivery slots</h2>
            <p className="small muted">If you add slots, customers must pick one at checkout.</p>
          </div>
        </div>
        {slots === null ? <Skeleton height={60} /> : null}
        {slots?.map((slot) => (
          <div className="summary-row" key={slot.id}>
            <span>{label(slot.startMinute)}–{label(slot.endMinute)} · capacity {slot.capacity}</span>
            <button className={`chip ${slot.active ? "active" : ""}`} onClick={() => toggleSlot(slot)}>
              {slot.active ? "active" : "off"}
            </button>
          </div>
        ))}
        {slots && slots.length === 0 ? <Empty glyph="clock" title="No slots yet" hint="Customers order anytime until you add a slot." /> : null}
        {data && data.daily.length > 0 ? (
          <MerchantSlotSuggestions daily={data.daily} onAdd={(startMinute, endMinute, capacityValue) => {
            setStart(startMinute);
            setEnd(endMinute);
            setCapacity(capacityValue);
            void createSlotWith(startMinute, endMinute, capacityValue);
          }} />
        ) : null}
        <div className="row wrap">
          <input className="input" type="time" value={label(start)} onChange={(event) => {
            const [h, m] = event.target.value.split(":").map(Number);
            setStart(h * 60 + m);
          }} aria-label="Slot start" />
          <input className="input" type="time" value={label(end)} onChange={(event) => {
            const [h, m] = event.target.value.split(":").map(Number);
            setEnd(h * 60 + m);
          }} aria-label="Slot end" />
          <input className="input" type="number" min={1} max={100} value={capacity} onChange={(event) => setCapacity(Number(event.target.value))} style={{ width: 80 }} aria-label="Slot capacity" />
          <button className="btn sm" onClick={createSlot}>Add slot</button>
        </div>
        {error ? <p className="small error-text">{error}</p> : null}
      </section>
    </>
  );
}

/**
 * Wave 7 (task 3.4): demand-derived slot suggestions. Peak evening windows
 * (18–20h, 20–22h) sized from the average daily order volume over 14 days.
 */
export function MerchantSlotSuggestions({
  daily,
  onAdd,
}: {
  daily: { day: string; orders: number }[];
  onAdd: (startMinute: number, endMinute: number, capacity: number) => void;
}) {
  const avgOrders = daily.reduce((sum, row) => sum + row.orders, 0) / Math.max(1, daily.length);
  if (avgOrders < 2) return null;
  const suggestions = [
    { startMinute: 18 * 60, endMinute: 20 * 60, label: "6–8 PM", expected: Math.max(1, Math.round(avgOrders / 2)) },
    { startMinute: 20 * 60, endMinute: 22 * 60, label: "8–10 PM", expected: Math.max(1, Math.round(avgOrders / 3)) },
  ];
  return (
    <div className="stack" aria-label="Suggested slots">
      <h3 style={{ fontSize: 14 }}>Suggested slots</h3>
      <p className="small muted">Based on ~{Math.round(avgOrders)} orders/day over the last 14 days.</p>
      {suggestions.map((slot) => (
        <div className="summary-row" key={slot.label}>
          <span>{slot.label} · ~{slot.expected} orders</span>
          <button className="btn sm secondary" onClick={() => onAdd(slot.startMinute, slot.endMinute, Math.max(2, slot.expected))}>
            Add {slot.label}
          </button>
        </div>
      ))}
    </div>
  );
}
