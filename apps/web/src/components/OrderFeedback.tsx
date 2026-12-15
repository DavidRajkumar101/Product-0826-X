import { useCallback, useEffect, useState } from "react";
import { Icon } from "./Icon";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { timeAgo } from "../lib/format";
import { StarRating } from "./StarRating";
import { Skeleton } from "./ui";
import { StaggeredList, Pulse } from "./motion";
import "./feedback.css";

type TargetRole = "SHOP" | "CUSTOMER" | "RIDER";
type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED";

interface OwnReview {
  targetRole: TargetRole;
  rating: number;
  comment: string | null;
  status: ReviewStatus;
  moderationNote: string | null;
}

interface EligibleTarget {
  targetRole: TargetRole;
  displayName: string;
  rating: number | null;
  ratingCount: number | null;
  review: OwnReview | null;
}

interface ApprovedReview {
  reviewerRole: string;
  reviewerDisplayName: string;
  targetRole: TargetRole;
  rating: number;
  comment: string | null;
  createdAt: string;
}

interface FeedbackResponse {
  canReview: boolean;
  eligibleTargets: EligibleTarget[];
  orderReviews: ApprovedReview[];
}

export function OrderFeedback({ orderId }: { orderId: string }) {
  const { token } = useAuth();
  const [data, setData] = useState<FeedbackResponse | null>(null);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    api<FeedbackResponse>(`/orders/${orderId}/feedback`, { token })
      .then((response) => {
        setData(response);
        setRatings(Object.fromEntries(response.eligibleTargets.map((target) => [target.targetRole, target.review?.rating ?? 5])));
        setComments(Object.fromEntries(response.eligibleTargets.map((target) => [target.targetRole, target.review?.comment ?? ""])));
      })
      .catch((cause: Error) => setError(cause.message));
  }, [orderId, token]);

  useEffect(load, [load]);

  async function submit(target: EligibleTarget) {
    if (!token || !ratings[target.targetRole]) return;
    setSaving(target.targetRole);
    setError(null);
    setNotice(null);
    try {
      const review = await api<OwnReview>(`/orders/${orderId}/feedback`, {
        method: "PUT",
        token,
        body: {
          targetRole: target.targetRole,
          rating: ratings[target.targetRole],
          comment: comments[target.targetRole]?.trim() || undefined,
        },
      });
      setData((current) => current ? {
        ...current,
        eligibleTargets: current.eligibleTargets.map((entry) => entry.targetRole === target.targetRole ? { ...entry, review } : entry),
      } : current);
      setNotice("Feedback submitted. It will appear publicly after admin approval.");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(null);
    }
  }

  if (error) return <div className="feedback-error">Could not load feedback: {error}</div>;
  if (!data) return <div className="order-feedback"><Skeleton height={100} /></div>;
  if (!data.canReview || data.eligibleTargets.length === 0) return null;

  return (
    <section className="order-feedback">
      <div className="feedback-heading">
        <div><span className="section-eyebrow">MUTUAL FEEDBACK</span><h2>How did everyone do?</h2><p>Your rating and comments are reviewed by nego admin before publication.</p></div>
        <span className="feedback-shield"><Icon name="shield" size={24} /></span>
      </div>
      {notice ? <div className="feedback-notice"><Icon name="check" size={12} className="icon-inline" /> {notice}</div> : null}
      <div className="feedback-targets">
        <StaggeredList staggerMs={40}>
          {data.eligibleTargets.map((target, index) => {
            const review = target.review;
            return (
              <motion.article className="feedback-target" key={target.targetRole} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04, type: "spring", stiffness: 340, damping: 26 }} whileHover={{ y: -2 }}>
                <div className="feedback-target-head">
                  <span className="feedback-target-icon">{target.targetRole === "SHOP" ? <Icon name="store" size={18} /> : target.targetRole === "RIDER" ? <Icon name="scooter" size={18} /> : <Icon name="user" size={18} />}</span>
                  <div><strong>{target.displayName}</strong><small>{target.targetRole === "SHOP" ? "Shop" : target.targetRole === "RIDER" ? "Delivery partner" : "Customer"}</small></div>
                  {review ? (
                    <motion.span
                      className={`badge ${review.status === "APPROVED" ? "open" : review.status === "REJECTED" ? "danger" : "neutral"}`}
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.2, type: "spring", stiffness: 340, damping: 26 }}
                    >
                      {review.status === "APPROVED" && (
                        <motion.span
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{ delay: 0.3, type: "spring", stiffness: 340, damping: 26 }}
                          className="verified-badge"
                        >
                          <Icon name="checkCircle" size={10} className="icon-inline" /> Verified
                        </motion.span>
                      )}
                      {review.status.toLowerCase()}
                    </motion.span>
                  ) : null}
                </div>
                {target.rating !== null && (target.ratingCount ?? 0) > 0 ? <span className="feedback-aggregate"><Icon name="star" size={11} className="icon-inline" /> {target.rating?.toFixed(1)} · {target.ratingCount} approved rating{target.ratingCount === 1 ? "" : "s"}</span> : null}
                <StarRating value={ratings[target.targetRole] ?? 5} onChange={(value) => setRatings((current) => ({ ...current, [target.targetRole]: value }))} label={`Rate ${target.displayName}`} />
                <textarea
                  value={comments[target.targetRole] ?? ""}
                  maxLength={500}
                  rows={2}
                  onChange={(event) => setComments((current) => ({ ...current, [target.targetRole]: event.target.value }))}
                  placeholder={`Share what went well or could improve with ${target.displayName}…`}
                  aria-label={`Feedback about ${target.displayName}`}
                />
                <div className="feedback-form-foot"><span>{comments[target.targetRole]?.length ?? 0}/500</span><button className="btn sm secondary" disabled={saving !== null} onClick={() => submit(target)}>{saving === target.targetRole ? "Submitting…" : review ? "Update & resubmit" : "Submit for approval"}</button></div>
                {review?.status === "REJECTED" && review.moderationNote ? <p className="moderation-note">Admin note: {review.moderationNote}</p> : null}
              </motion.article>
            );
          })}
        </StaggeredList>
      </div>
      {data.orderReviews.length > 0 ? (
        <div className="approved-reviews">
          <h3>Approved order feedback</h3>
          <StaggeredList staggerMs={40}>
            {data.orderReviews.map((review, index) => (
              <motion.article
                className="approved-review"
                key={`${review.reviewerRole}-${review.targetRole}-${index}`}
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04, type: "spring", stiffness: 340, damping: 26 }}
              >
                <div><strong>{review.reviewerDisplayName}</strong><span>about {review.targetRole.toLowerCase()} · {timeAgo(review.createdAt)}</span></div>
                <StarRating value={review.rating} size="sm" label="Approved rating" />
                {review.comment ? <p>“{review.comment}”</p> : null}
                {review.reviewerRole === "CUSTOMER" && (
                  <motion.span
                    className="verified-badge"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: 0.2, type: "spring", stiffness: 340, damping: 26 }}
                  >
                    <Icon name="checkCircle" size={10} className="icon-inline" /> Verified purchase
                  </motion.span>
                )}
              </motion.article>
            ))}
          </StaggeredList>
        </div>
      ) : null}
    </section>
  );
}

export function FeedbackLauncher({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="feedback-launcher">
      <button className="feedback-launch-button" onClick={() => setOpen((value) => !value)}><Icon name="star" size={14} className="icon-inline" /> {open ? "Hide feedback" : "Rate this order"}</button>
      {open ? <OrderFeedback orderId={orderId} /> : null}
    </div>
  );
}
