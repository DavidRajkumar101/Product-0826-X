import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { rupees } from "../lib/format";
import { Skeleton } from "./ui";

interface Insights {
  tipsPaise: number;
  tippedJobs: number;
  hourly: { hour: number; jobs: number; earningsPaise: number }[];
  funnel: { offered: number; accepted: number; delivered: number; acceptanceRate: number; avgRating: number | null };
}

export function RiderInsights() {
  const { token } = useAuth();
  const [insights, setInsights] = useState<Insights | null>(null);

  useEffect(() => {
    if (!token) return;
    api<Insights>("/riders/insights", { token }).then(setInsights).catch(() => setInsights(null));
  }, [token]);

  if (!token || !insights) return insights === null && token ? null : <Skeleton height={80} />;

  const maxEarnings = Math.max(1, ...insights.hourly.map((row) => row.earningsPaise));

  // Wave 7 (task 3.5): best 2-hour window from hourly demand (last 30 days).
  const hourlyByHour = new Map(insights.hourly.map((row) => [row.hour, row.earningsPaise]));
  let bestWindow: { start: number; total: number } | null = null;
  for (let start = 6; start <= 22; start += 1) {
    const total = (hourlyByHour.get(start) ?? 0) + (hourlyByHour.get(start + 1) ?? 0);
    if (!bestWindow || total > bestWindow.total) bestWindow = { start, total };
  }

  return (
    <section className="panel stack" aria-label="Rider insights">
      <div className="row wrap">
        <div>
          <h2 style={{ fontSize: 17 }}>Your insights</h2>
          <p className="small muted">Tips, demand by hour and acceptance over the last 30 days.</p>
        </div>
      </div>
      <div className="wallet-stats">
        <div><strong>{rupees(insights.tipsPaise)}</strong><small>tips · {insights.tippedJobs} tipped jobs</small></div>
        <div><strong>{Math.round(insights.funnel.acceptanceRate * 100)}%</strong><small>acceptance · {insights.funnel.accepted}/{insights.funnel.offered}</small></div>
        <div><strong>{insights.funnel.avgRating === null ? "—" : <><Icon name="star" size={13} className="icon-inline" /> {insights.funnel.avgRating.toFixed(1)}</>}</strong><small>{insights.funnel.delivered} delivered</small></div>
      </div>
      {insights.hourly.length > 0 ? (
        <>
          <div className="divider" />
          <h3 style={{ fontSize: 14 }}>Demand by hour</h3>
          <div className="hourly-chart" aria-hidden>
            {insights.hourly.map((row) => (
              <i
                key={row.hour}
                style={{ height: `${Math.max(6, Math.round((row.earningsPaise / maxEarnings) * 100))}%` }}
                title={`${String(row.hour).padStart(2, "0")}:00 — ${row.jobs} jobs, ${rupees(row.earningsPaise)}`}
              />
            ))}
          </div>
          {bestWindow && bestWindow.total > 0 ? (
            <p className="small">
              <Icon name="bolt" size={12} className="icon-inline" /> Best window for you:{" "}
              <strong>{String(bestWindow.start).padStart(2, "0")}:00–{String(bestWindow.start + 2).padStart(2, "0")}:00</strong>{" "}
              (highest earnings in the last 30 days)
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
