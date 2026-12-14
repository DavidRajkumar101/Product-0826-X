import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { timeAgo } from "../lib/format";
import { Empty, Skeleton, Toast } from "./ui";
import { StarRating } from "./StarRating";

interface AdminReview {
  id: string;
  orderId: string;
  orderCode: string;
  reviewerRole: string;
  reviewerDisplayName: string;
  targetRole: string;
  targetDisplayName: string;
  rating: number;
  comment: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  moderationNote: string | null;
  createdAt: string;
}

export function FeedbackModeration() {
  const { token } = useAuth();
  const [filter, setFilter] = useState<"PENDING" | "APPROVED" | "REJECTED" | "ALL">("PENDING");
  const [reviews, setReviews] = useState<AdminReview[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(() => {
    if (!token) return;
    const request = ++requestRef.current;
    setReviews(null);
    const query = filter === "ALL" ? "" : `?status=${filter}`;
    api<AdminReview[]>(`/admin/feedback${query}`, { token })
      .then((response) => {
        if (request !== requestRef.current) return;
        setReviews(response);
        setError(null);
      })
      .catch((cause: Error) => {
        if (request === requestRef.current) setError(cause.message);
      });
  }, [filter, token]);
  useEffect(load, [load]);

  async function moderate(review: AdminReview, status: "APPROVED" | "REJECTED") {
    if (!token) return;
    setBusy(review.id);
    try {
      await api(`/admin/feedback/${review.id}`, { method: "PATCH", token, body: { status, note: notes[review.id]?.trim() || undefined } });
      setToast(`Feedback ${status.toLowerCase()}${status === "APPROVED" ? " · public rating updated" : ""}`);
      load();
    } catch (cause) {
      setToast((cause as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="panel stack moderation-panel">
      <div className="section-head"><div><span className="section-eyebrow">TRUST & SAFETY</span><h2>Feedback moderation</h2></div><p>Only approved ratings affect public scores</p></div>
      <div className="tabs moderation-tabs">
        {(["PENDING", "APPROVED", "REJECTED", "ALL"] as const).map((status) => <button key={status} className={filter === status ? "active" : ""} onClick={() => setFilter(status)}>{status === "ALL" ? "All" : status.charAt(0) + status.slice(1).toLowerCase()}</button>)}
      </div>
      {error ? <Empty glyph="alert" title="Could not load feedback" hint={error} /> : null}
      {!reviews && !error ? <Skeleton height={100} /> : null}
      {reviews?.length === 0 ? <Empty glyph="checkCircle" title={`No ${filter.toLowerCase()} feedback`} hint="New participant ratings appear here for review." /> : null}
      <div className="moderation-list">
        {reviews?.map((review) => (
          <article className="moderation-review" key={review.id}>
            <div className="moderation-review-head"><div><strong>{review.reviewerDisplayName} <span>→ {review.targetDisplayName}</span></strong><p>{review.orderCode} · {review.reviewerRole} to {review.targetRole} · {timeAgo(review.createdAt)}</p></div><StarRating value={review.rating} size="sm" /></div>
            {review.comment ? <p className="moderation-comment">“{review.comment}”</p> : <p className="moderation-comment empty-comment">Rating only, no written comment.</p>}
            {review.moderationNote ? <p className="moderation-existing-note">Previous note: {review.moderationNote}</p> : null}
            <div className="moderation-actions"><input value={notes[review.id] ?? ""} maxLength={500} onChange={(event) => setNotes((current) => ({ ...current, [review.id]: event.target.value }))} placeholder="Moderation note (optional)" aria-label={`Moderation note for ${review.orderCode}`} /><button className="btn sm secondary" disabled={busy !== null} onClick={() => moderate(review, "REJECTED")}>Reject</button><button className="btn sm" disabled={busy !== null} onClick={() => moderate(review, "APPROVED")}>{busy === review.id ? "Saving…" : "Approve"}</button></div>
          </article>
        ))}
      </div>
      <Toast message={toast} />
    </section>
  );
}
