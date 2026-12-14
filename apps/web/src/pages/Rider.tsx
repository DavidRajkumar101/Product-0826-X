import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { rupees, statusLabel, timeAgo } from "../lib/format";
import { useSocketEvent } from "../lib/socket";
import { Empty, Skeleton, StatusBadge, Toast } from "../components/ui";
import { OrderChat } from "../components/OrderChat";
import { FeedbackLauncher } from "../components/OrderFeedback";
import { RiderOnboarding } from "../components/RiderOnboarding";
import { RiderInsights } from "../components/RiderInsights";
import { SkeletonFade, StaggeredStack } from "../components/motion";

interface AvailableJob {
  id: string;
  payout_paise: number;
  distance_m: number;
  order_id: string;
  code: string;
  total_paise: number;
  shop_name: string;
  shop_area: string;
  drop_area: string | null;
  item_count: number;
  created_at: string;
}

interface ActiveJob {
  id: string;
  status: string;
  payout_paise: number;
  distance_m: number;
  order_id: string;
  code: string;
  order_status: string;
  shop_name: string;
  drop_area: string | null;
  drop_line?: string | null;
  drop_line2?: string | null;
  delivery_instructions?: string | null;
  recipient_name?: string | null;
  recipient_phone?: string | null;
}

interface Earnings {
  lifetimePaise: number;
  jobs: number;
  todayPaise: number;
  todayJobs: number;
  weekPaise: number;
  weekJobs: number;
  recent: { order_id: string; amount_paise: number; code: string; created_at: string }[];
}

export default function Rider() {
  const { token } = useAuth();
  const [jobs, setJobs] = useState<{ available: AvailableJob[]; active: ActiveJob[] } | null>(null);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [online, setOnline] = useState(true);
  const [activeJob, setActiveJob] = useState<ActiveJob | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kycState, setKycState] = useState<{ token: string; status: string | null } | null>(null);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const loadVersion = useRef(0);
  const kycStatus = token && kycState?.token === token ? kycState.status : null;
  const handleKycStatus = useCallback((status: string | null) => {
    if (token) setKycState({ token, status });
  }, [token]);

  const load = useCallback(() => {
    if (!token || kycStatus !== "APPROVED") return;
    const requestToken = token;
    const version = ++loadVersion.current;
    const current = () => version === loadVersion.current && tokenRef.current === requestToken;
    setError(null);
    api<{ available: AvailableJob[]; active: ActiveJob[] }>("/delivery/jobs", { token: requestToken })
      .then((response) => {
        if (!current()) return;
        setJobs(response);
        setActiveJob((currentJob) => {
          if (currentJob) {
            const refreshed = response.active.find((job) => job.id === currentJob.id);
            return refreshed ? { ...currentJob, ...refreshed } : null;
          }
          return response.active[0] ?? null;
        });
      })
      .catch((cause: Error) => { if (current()) setError(cause.message); });
    api<Earnings>("/riders/earnings", { token: requestToken })
      .then((response) => { if (current()) setEarnings(response); })
      .catch(() => undefined);
  }, [token, kycStatus]);

  useEffect(() => {
    loadVersion.current += 1;
    setKycState(null);
    setJobs(null);
    setEarnings(null);
    setActiveJob(null);
    setOnline(false);
    setOtp("");
    setBusy(false);
    setError(null);
  }, [token]);

  useEffect(load, [load]);
  useSocketEvent(token, "rider.job.offered", load);
  useSocketEvent(token, "order.updated", load);

  useEffect(() => {
    if (!token || kycStatus !== "APPROVED") return;
    let cancelled = false;
    api<{ rider?: { is_online: boolean } }>("/auth/me", { token })
      .then((me) => { if (!cancelled) setOnline(Boolean(me.rider?.is_online)); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [token, kycStatus]);

  useEffect(() => {
    if (!token || kycStatus !== "APPROVED" || !activeJob?.id) return;
    let cancelled = false;
    api<ActiveJob>(`/delivery/jobs/${activeJob.id}`, { token })
      .then((detail) => {
        if (!cancelled) setActiveJob((current) => current?.id === detail.id ? { ...current, ...detail } : current);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [token, kycStatus, activeJob?.id]);

  // Share the rider's position while a run is active so the customer's
  // tracking map has something real to show. Browsers may deny geolocation;
  // the run still works without it.
  useEffect(() => {
    if (!token || kycStatus !== "APPROVED" || !activeJob) return;
    const share = () => {
      navigator.geolocation?.getCurrentPosition(
        (position) => {
          void api("/riders/location", {
            method: "POST",
            token,
            body: { lat: position.coords.latitude, lng: position.coords.longitude },
          }).catch(() => undefined);
        },
        () => undefined,
        { timeout: 5000, maximumAge: 30000 },
      );
    };
    share();
    const timer = window.setInterval(share, 30000);
    return () => window.clearInterval(timer);
  }, [token, kycStatus, activeJob?.id, activeJob?.status]);

  async function toggleOnline() {
    if (!token) return;
    const next = !online;
    setOnline(next);
    try {
      await api("/riders/availability", { method: "PATCH", token, body: { isOnline: next } });
    } catch (cause) {
      setOnline(!next);
      setToast((cause as Error).message);
    }
  }

  async function accept(job: AvailableJob) {
    if (!token) return;
    setBusy(true);
    try {
      await api(`/delivery/jobs/${job.id}/accept`, { method: "POST", token });
      setToast("Job accepted — head to the shop");
      load();
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "arrive" | "start") {
    if (!token || !activeJob) return;
    setBusy(true);
    try {
      await api(`/delivery/jobs/${activeJob.id}/${action}`, { method: "POST", token });
      load();
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitOtp(kind: "pickup" | "deliver") {
    if (!token || !activeJob) return;
    setBusy(true);
    try {
      await api(`/delivery/jobs/${activeJob.id}/${kind}`, {
        method: "POST",
        token,
        body: { otp: otp.trim() },
      });
      setOtp("");
      setToast(kind === "pickup" ? "Picked up — deliver safely" : "Delivered. Payout added.");
      load();
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!token) return <Empty glyph="lock" title="Sign in as a rider" hint="Sign in with your mobile number to continue." />;
  if (kycStatus !== "APPROVED") {
    return (
      <div className="page">
        <RiderOnboarding key={token} token={token} onStatusChange={handleKycStatus} />
      </div>
    );
  }

  return (
    <div className="page">
      <section className="panel stack">
        <div className="row wrap">
          <div style={{ flex: 1 }}>
            <h2>Today</h2>
            <p className="small muted">{online ? "You are online" : "You are offline"}</p>
          </div>
          <button className={`btn ${online ? "secondary" : ""}`} onClick={toggleOnline}>
            {online ? "Go offline" : "Go online"}
          </button>
        </div>
        <div className="kpi-grid">
          <div className="kpi">
            <span>Today</span>
            <strong>{rupees(earnings?.todayPaise)}</strong>
            <small>{earnings?.todayJobs ?? 0} deliveries</small>
          </div>
          <div className="kpi">
            <span>This week</span>
            <strong>{rupees(earnings?.weekPaise)}</strong>
            <small>{earnings?.weekJobs ?? 0} deliveries</small>
          </div>
          <div className="kpi">
            <span>Lifetime</span>
            <strong>{rupees(earnings?.lifetimePaise)}</strong>
            <small>{earnings?.jobs ?? 0} deliveries</small>
          </div>
        </div>
      </section>

      <RiderInsights />

      {error ? <Empty glyph="alert" title="Could not load runs" hint={error} /> : null}

      {activeJob ? (
        <>
        <section className="panel stack" style={{ borderColor: "var(--brand)" }}>
          <div className="row wrap">
            <div style={{ flex: 1 }}>
              <h2 style={{ fontSize: 18 }}>Active run · {activeJob.code}</h2>
              <p className="small muted">
                {activeJob.shop_name} · drop {activeJob.drop_area ?? "customer"}
              </p>
            </div>
            <StatusBadge status={activeJob.status} label={statusLabel(activeJob.status)} />
          </div>

          <div className="summary-row">
            <span>Payout</span>
            <strong>{rupees(activeJob.payout_paise)}</strong>
          </div>

          {activeJob.recipient_name || activeJob.drop_line ? (
            <div className="delivery-recipient-card">
              <span aria-hidden>⌖</span>
              <div>
                <strong>Recipient: {activeJob.recipient_name ?? "Customer"}</strong>
                {activeJob.recipient_phone ? <a href={`tel:${activeJob.recipient_phone}`}>{activeJob.recipient_phone}</a> : null}
                {activeJob.drop_line ? <p>{activeJob.drop_line}{activeJob.drop_line2 ? `, ${activeJob.drop_line2}` : ""}, {activeJob.drop_area}</p> : null}
                {activeJob.delivery_instructions ? <small>Instructions: {activeJob.delivery_instructions}</small> : null}
              </div>
            </div>
          ) : null}

          {activeJob.status === "HEADING_TO_SHOP" ? (
            <button className="btn" disabled={busy} onClick={() => act("arrive")}>
              I have reached the shop
            </button>
          ) : null}

          {["HEADING_TO_SHOP", "ARRIVED_AT_SHOP"].includes(activeJob.status) ? (
            <div className="stack">
              <p className="small muted">Ask the shop for their 6-digit pickup code.</p>
              <div className="row">
                <input
                  className="field"
                  style={{ flex: 1, border: "1px solid var(--line)", borderRadius: 11, padding: 12 }}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="Pickup code"
                  inputMode="numeric"
                />
                <button className="btn" disabled={busy || otp.length !== 6} onClick={() => submitOtp("pickup")}>
                  Confirm pickup
                </button>
              </div>
            </div>
          ) : null}

          {activeJob.status === "PICKED_UP" ? (
            <button className="btn" disabled={busy} onClick={() => act("start")}>
              Start delivery
            </button>
          ) : null}

          {["HEADING_TO_CUSTOMER", "ARRIVED_AT_CUSTOMER"].includes(activeJob.status) ? (
            <div className="stack">
              <p className="small muted">Ask the customer for their delivery code at the door.</p>
              <div className="row">
                <input
                  style={{ flex: 1, border: "1px solid var(--line)", borderRadius: 11, padding: 12 }}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="Delivery code"
                  inputMode="numeric"
                />
                <button className="btn" disabled={busy || otp.length !== 6} onClick={() => submitOtp("deliver")}>
                  Complete delivery
                </button>
              </div>
            </div>
          ) : null}
        </section>
        <OrderChat orderId={activeJob.order_id} peerName="the customer" />
        </>
      ) : null}

      <div className="section-head">
        <h2>Available runs</h2>
        <p>{jobs?.available.length ?? 0} nearby</p>
      </div>

      <SkeletonFade
        isLoaded={jobs !== null}
        skeleton={<Skeleton height={110} />}
        content={
          <>
      {jobs && jobs.available.length === 0 ? (
        <Empty glyph="scooter" title="No runs right now" hint="Stay online — new pickups appear here instantly." />
      ) : null}
      <StaggeredStack staggerMs={40} gap={12}>
      {jobs?.available.map((job) => (
        <div className="list-card" key={job.id}>
          <div className="list-head">
            <div>
              <h4>
                {job.shop_name} → {job.drop_area ?? "customer"}
              </h4>
              <p>
                {job.item_count} item{job.item_count === 1 ? "" : "s"} · {(job.distance_m / 1000).toFixed(1)} km ·{" "}
                {timeAgo(job.created_at)}
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <strong>{rupees(job.payout_paise)}</strong>
              <p className="small muted">payout</p>
            </div>
          </div>
          <div className="row">
            <span className="small muted">Order {job.code}</span>
            <div className="spacer" />
            <button className="btn sm" disabled={busy} onClick={() => accept(job)}>
              Accept run
            </button>
          </div>
        </div>
      ))}
      </StaggeredStack>
          </>
        }
      />

      {earnings && earnings.recent.length > 0 ? (
        <section className="panel stack">
          <h2 style={{ fontSize: 17 }}>Recent payouts</h2>
          <StaggeredStack staggerMs={40} gap={8}>
            {earnings.recent.map((entry) => (
              <div className="payout-entry" key={`${entry.order_id}-${entry.created_at}`}>
                <div className="summary-row">
                  <span>{entry.code} · {timeAgo(entry.created_at)}</span>
                  <span>{rupees(entry.amount_paise)}</span>
                </div>
                <FeedbackLauncher orderId={entry.order_id} />
              </div>
            ))}
          </StaggeredStack>
        </section>
      ) : null}
      <Toast message={toast} />
    </div>
  );
}
