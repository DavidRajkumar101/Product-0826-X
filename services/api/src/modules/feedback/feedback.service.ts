import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import type { Role } from "../../common/auth";
import { AppError } from "../../common/errors";
import { Db } from "../../db/db.service";
import type {
  AdminFeedbackQueryDto,
  FeedbackStatus,
  FeedbackTargetRole,
  ModerateFeedbackDto,
  UpsertFeedbackDto,
} from "./feedback.dto";

type ReviewerRole = "CUSTOMER" | "MERCHANT" | "RIDER";
type Actor = { id: string; role: Role };

interface OrderContext {
  id: string;
  status: string;
  customer_id: string;
  shop_id: string;
  owner_user_id: string;
  rider_id: string | null;
  shop_name: string;
  shop_rating: string | number;
  shop_rating_count: number;
  customer_display_name: string | null;
  rider_display_name: string | null;
  rider_rating: string | number | null;
  rider_rating_count: number | null;
}

interface FeedbackRow {
  target_role: FeedbackTargetRole;
  rating: number;
  comment: string | null;
  status: FeedbackStatus;
  moderated_at: Date | null;
  moderation_note: string | null;
  created_at: Date;
  updated_at: Date;
}

interface ApprovedReviewRow {
  reviewer_role: ReviewerRole;
  reviewer_display_name: string;
  target_role: FeedbackTargetRole;
  rating: number;
  comment: string | null;
  status: FeedbackStatus;
  created_at: Date;
  updated_at: Date;
}

interface TargetRef {
  role: FeedbackTargetRole;
  userId: string | null;
  shopId: string | null;
}

interface FeedbackTargetRow {
  id: string;
  reviewer_user_id: string;
  target_role: FeedbackTargetRole;
  target_user_id: string | null;
  target_shop_id: string | null;
}

interface AdminFeedbackRow extends FeedbackTargetRow {
  order_id: string;
  order_code: string;
  reviewer_role: ReviewerRole;
  reviewer_display_name: string;
  target_display_name: string;
  rating: number;
  comment: string | null;
  status: FeedbackStatus;
  moderated_by: string | null;
  moderated_at: Date | null;
  moderation_note: string | null;
  created_at: Date;
  updated_at: Date;
}

const REVIEWABLE_ORDER_STATUSES = ["DELIVERED", "COMPLETED"] as const;
const ELIGIBLE_TARGETS: Record<ReviewerRole, readonly FeedbackTargetRole[]> = {
  CUSTOMER: ["SHOP", "RIDER"],
  MERCHANT: ["CUSTOMER", "RIDER"],
  RIDER: ["CUSTOMER", "SHOP"],
};

const ORDER_CONTEXT_SELECT = `
  SELECT o.id, o.status, o.customer_id, o.shop_id,
         s.owner_user_id, s.name AS shop_name,
         s.rating AS shop_rating, s.rating_count AS shop_rating_count,
         j.rider_id,
         cp.display_name AS customer_display_name,
         rp.display_name AS rider_display_name,
         rp.rating AS rider_rating, rp.rating_count AS rider_rating_count
    FROM orders o
    JOIN shops s ON s.id = o.shop_id
    LEFT JOIN delivery_jobs j ON j.order_id = o.id
    LEFT JOIN customer_profiles cp ON cp.user_id = o.customer_id
    LEFT JOIN rider_profiles rp ON rp.user_id = j.rider_id
   WHERE o.id = $1`;

const APPROVED_ORDER_REVIEWS_SELECT = `
  SELECT f.reviewer_role, f.target_role, f.rating, f.comment, f.status,
         f.created_at, f.updated_at,
         CASE f.reviewer_role
           WHEN 'CUSTOMER' THEN COALESCE(reviewer_cp.display_name, 'Customer')
           WHEN 'MERCHANT' THEN order_shop.name
           WHEN 'RIDER' THEN COALESCE(reviewer_rp.display_name, 'Delivery partner')
         END AS reviewer_display_name
    FROM order_feedback f
    JOIN orders o ON o.id = f.order_id
    JOIN shops order_shop ON order_shop.id = o.shop_id
    LEFT JOIN customer_profiles reviewer_cp
      ON f.reviewer_role = 'CUSTOMER' AND reviewer_cp.user_id = f.reviewer_user_id
    LEFT JOIN rider_profiles reviewer_rp
      ON f.reviewer_role = 'RIDER' AND reviewer_rp.user_id = f.reviewer_user_id
   WHERE f.order_id = $1 AND f.status = 'APPROVED'
   ORDER BY f.created_at ASC`;

const ADMIN_FEEDBACK_SELECT = `
  SELECT f.id, f.order_id, o.code AS order_code,
         f.reviewer_user_id, f.reviewer_role,
         f.target_role, f.target_user_id, f.target_shop_id,
         f.rating, f.comment, f.status,
         f.moderated_by, f.moderated_at, f.moderation_note,
         f.created_at, f.updated_at,
         CASE f.reviewer_role
           WHEN 'CUSTOMER' THEN COALESCE(reviewer_cp.display_name, 'Customer')
           WHEN 'MERCHANT' THEN order_shop.name
           WHEN 'RIDER' THEN COALESCE(reviewer_rp.display_name, 'Delivery partner')
         END AS reviewer_display_name,
         CASE f.target_role
           WHEN 'SHOP' THEN target_shop.name
           WHEN 'CUSTOMER' THEN COALESCE(target_cp.display_name, 'Customer')
           WHEN 'RIDER' THEN COALESCE(target_rp.display_name, 'Delivery partner')
         END AS target_display_name
    FROM order_feedback f
    JOIN orders o ON o.id = f.order_id
    JOIN shops order_shop ON order_shop.id = o.shop_id
    LEFT JOIN shops target_shop ON target_shop.id = f.target_shop_id
    LEFT JOIN customer_profiles reviewer_cp
      ON f.reviewer_role = 'CUSTOMER' AND reviewer_cp.user_id = f.reviewer_user_id
    LEFT JOIN rider_profiles reviewer_rp
      ON f.reviewer_role = 'RIDER' AND reviewer_rp.user_id = f.reviewer_user_id
    LEFT JOIN customer_profiles target_cp
      ON f.target_role = 'CUSTOMER' AND target_cp.user_id = f.target_user_id
    LEFT JOIN rider_profiles target_rp
      ON f.target_role = 'RIDER' AND target_rp.user_id = f.target_user_id`;

@Injectable()
export class FeedbackService {
  constructor(private readonly db: Db) {}

  async orderFeedback(orderId: string, actor: Actor) {
    const order = await this.db.one<OrderContext>(ORDER_CONTEXT_SELECT, [orderId]);
    if (!order) throw AppError.notFound("order_not_found", "Order not found");
    const reviewerRole = this.assertParticipant(order, actor);
    const canReview = this.isReviewable(order.status);

    if (!canReview) {
      return {
        orderId: order.id,
        orderStatus: order.status,
        canReview: false,
        eligibleTargets: [],
        orderReviews: [],
      };
    }

    const targetRoles = ELIGIBLE_TARGETS[reviewerRole].filter(
      (targetRole) => targetRole !== "RIDER" || Boolean(order.rider_id),
    );
    const [ownReviews, approvedRows] = await Promise.all([
      this.db.query<FeedbackRow>(
        `SELECT target_role, rating, comment, status, moderated_at, moderation_note,
                created_at, updated_at
           FROM order_feedback
          WHERE order_id = $1 AND reviewer_user_id = $2
            AND target_role = ANY($3::text[])
          ORDER BY target_role`,
        [orderId, actor.id, [...targetRoles]],
      ),
      this.db.query<ApprovedReviewRow>(APPROVED_ORDER_REVIEWS_SELECT, [orderId]),
    ]);

    return {
      orderId: order.id,
      orderStatus: order.status,
      canReview: true,
      eligibleTargets: targetRoles.map((targetRole) =>
        this.presentEligibleTarget(
          order,
          targetRole,
          ownReviews.find((review) => review.target_role === targetRole),
        ),
      ),
      orderReviews: approvedRows.map((review) => this.presentApprovedReview(review)),
    };
  }

  async upsert(orderId: string, actor: Actor, input: UpsertFeedbackDto) {
    return this.db.tx(async (client) => {
      const orderResult = await client.query<OrderContext>(
        `${ORDER_CONTEXT_SELECT} FOR UPDATE OF o`,
        [orderId],
      );
      const order = orderResult.rows[0];
      if (!order) throw AppError.notFound("order_not_found", "Order not found");
      const reviewerRole = this.assertParticipant(order, actor);
      if (!this.isReviewable(order.status)) {
        throw AppError.conflict(
          "order_not_delivered",
          "Feedback is available after the order is delivered",
          { status: order.status },
        );
      }

      const target = this.resolveTarget(order, reviewerRole, input.targetRole, actor.id);
      const existing = await client.query<{
        target_user_id: string | null;
        target_shop_id: string | null;
      }>(
        `SELECT target_user_id, target_shop_id
           FROM order_feedback
          WHERE order_id = $1 AND reviewer_user_id = $2 AND target_role = $3
          FOR UPDATE`,
        [orderId, actor.id, input.targetRole],
      );
      const prior = existing.rows[0];
      if (
        prior &&
        (prior.target_user_id !== target.userId || prior.target_shop_id !== target.shopId)
      ) {
        throw AppError.conflict(
          "feedback_target_mismatch",
          "The existing review belongs to a different target",
        );
      }

      // Existing feedback is locked before its aggregate, matching moderation.
      // This also blocks an admin decision while the author is editing.
      const aggregateTargetExists = await this.lockAggregateTarget(client, target);
      if (!aggregateTargetExists) {
        throw AppError.notFound("feedback_target_missing", "Feedback target profile not found");
      }

      const saved = await client.query<FeedbackRow>(
        `INSERT INTO order_feedback
           (order_id, reviewer_user_id, reviewer_role, target_role,
            target_user_id, target_shop_id, rating, comment)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (order_id, reviewer_user_id, target_role) DO UPDATE SET
           rating = EXCLUDED.rating,
           comment = EXCLUDED.comment,
           status = 'PENDING',
           moderated_by = NULL,
           moderated_at = NULL,
           moderation_note = NULL,
           updated_at = now()
         RETURNING target_role, rating, comment, status, moderated_at,
                   moderation_note, created_at, updated_at`,
        [
          orderId,
          actor.id,
          reviewerRole,
          target.role,
          target.userId,
          target.shopId,
          input.rating,
          input.comment?.trim() || null,
        ],
      );
      const review = saved.rows[0];
      if (!review) throw AppError.internal("feedback_save_failed", "Feedback could not be saved");

      // Editing an approved review makes it pending above. Recompute in the
      // same transaction so its old rating stops contributing immediately.
      await this.refreshApprovedAggregate(client, target);
      return this.presentOwnReview(review);
    });
  }

  async listAdmin(actor: Actor, filters: AdminFeedbackQueryDto) {
    this.assertAdmin(actor);
    const where: string[] = [];
    const params: unknown[] = [];
    const addFilter = (sql: string, value: string) => {
      params.push(value);
      where.push(sql.replace("?", `$${params.length}`));
    };

    if (filters.status) addFilter("f.status = ?", filters.status);
    if (filters.orderId) addFilter("f.order_id = ?", filters.orderId);
    if (filters.targetRole) addFilter("f.target_role = ?", filters.targetRole);
    if (filters.targetId) {
      params.push(filters.targetId);
      where.push(
        `(f.target_user_id = $${params.length} OR f.target_shop_id = $${params.length})`,
      );
    }

    const rows = await this.db.query<AdminFeedbackRow>(
      `${ADMIN_FEEDBACK_SELECT}
       ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY f.created_at DESC
       LIMIT 200`,
      params,
    );
    return rows.map((row) => this.presentAdminReview(row));
  }

  async moderate(feedbackId: string, actor: Actor, input: ModerateFeedbackDto) {
    this.assertAdmin(actor);
    await this.db.tx(async (client) => {
      // Lock feedback before its aggregate, as author upserts do. An edit cannot
      // slip in while this decision waits for another target aggregate update.
      const lockedResult = await client.query<FeedbackTargetRow>(
        `SELECT id, reviewer_user_id, target_role, target_user_id, target_shop_id
           FROM order_feedback WHERE id = $1 FOR UPDATE`,
        [feedbackId],
      );
      const locked = lockedResult.rows[0];
      if (!locked) throw AppError.notFound("feedback_not_found", "Feedback not found");
      if (locked.reviewer_user_id === actor.id) {
        throw AppError.forbidden("self_moderation_not_allowed", "You cannot moderate your own review");
      }
      const target = this.targetFromRow(locked);
      await this.lockAggregateTarget(client, target);

      await client.query(
        `UPDATE order_feedback
            SET status = $2, moderated_by = $3, moderated_at = now(),
                moderation_note = $4, updated_at = now()
          WHERE id = $1`,
        [feedbackId, input.status, actor.id, input.note?.trim() || null],
      );
      await this.refreshApprovedAggregate(client, target);
    });

    const row = await this.db.one<AdminFeedbackRow>(
      `${ADMIN_FEEDBACK_SELECT} WHERE f.id = $1`,
      [feedbackId],
    );
    if (!row) throw AppError.notFound("feedback_not_found", "Feedback not found");
    return this.presentAdminReview(row);
  }

  private assertParticipant(order: OrderContext, actor: Actor): ReviewerRole {
    if (actor.role === "CUSTOMER" && order.customer_id === actor.id) return "CUSTOMER";
    if (actor.role === "MERCHANT" && order.owner_user_id === actor.id) return "MERCHANT";
    if (actor.role === "RIDER" && order.rider_id === actor.id) return "RIDER";
    throw AppError.forbidden("order_not_participant", "You are not a participant in this order");
  }

  private assertAdmin(actor: Actor): void {
    if (actor.role !== "ADMIN") {
      throw AppError.forbidden("admin_required", "Only an admin can moderate feedback");
    }
  }

  private isReviewable(status: string): boolean {
    return (REVIEWABLE_ORDER_STATUSES as readonly string[]).includes(status);
  }

  private resolveTarget(
    order: OrderContext,
    reviewerRole: ReviewerRole,
    targetRole: FeedbackTargetRole,
    actorId: string,
  ): TargetRef {
    if (!ELIGIBLE_TARGETS[reviewerRole].includes(targetRole)) {
      throw AppError.badRequest(
        "invalid_feedback_direction",
        `${reviewerRole} cannot review ${targetRole}`,
      );
    }

    const target: TargetRef =
      targetRole === "SHOP"
        ? { role: targetRole, userId: null, shopId: order.shop_id }
        : targetRole === "CUSTOMER"
          ? { role: targetRole, userId: order.customer_id, shopId: null }
          : { role: targetRole, userId: order.rider_id, shopId: null };

    if (target.role === "RIDER" && !target.userId) {
      throw AppError.conflict("rider_not_assigned", "No delivery rider is assigned to this order");
    }
    if (target.userId === actorId || (target.role === "SHOP" && order.owner_user_id === actorId)) {
      throw AppError.badRequest("self_feedback_not_allowed", "You cannot review yourself");
    }
    return target;
  }

  private targetFromRow(row: FeedbackTargetRow): TargetRef {
    return {
      role: row.target_role,
      userId: row.target_user_id,
      shopId: row.target_shop_id,
    };
  }

  /** Serializes aggregate recomputation for one shop or rider. */
  private async lockAggregateTarget(client: PoolClient, target: TargetRef): Promise<boolean> {
    if (target.role === "CUSTOMER") return true;
    if (target.role === "SHOP") {
      if (!target.shopId) return false;
      const result = await client.query("SELECT id FROM shops WHERE id = $1 FOR UPDATE", [
        target.shopId,
      ]);
      return (result.rowCount ?? 0) > 0;
    }
    if (!target.userId) return false;
    const result = await client.query(
      "SELECT user_id FROM rider_profiles WHERE user_id = $1 FOR UPDATE",
      [target.userId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** Caller must hold the target profile/shop row lock for the whole transaction. */
  private async refreshApprovedAggregate(client: PoolClient, target: TargetRef): Promise<void> {
    if (target.role === "SHOP" && target.shopId) {
      await client.query(
        `WITH stats AS (
           SELECT COALESCE(ROUND(AVG(rating), 1), 0)::numeric(2,1) AS rating,
                  COUNT(*)::integer AS rating_count
             FROM order_feedback
            WHERE target_role = 'SHOP' AND target_shop_id = $1 AND status = 'APPROVED'
         )
         UPDATE shops AS s
            SET rating = stats.rating, rating_count = stats.rating_count
           FROM stats
          WHERE s.id = $1`,
        [target.shopId],
      );
      return;
    }
    if (target.role === "RIDER" && target.userId) {
      await client.query(
        `WITH stats AS (
           SELECT COALESCE(ROUND(AVG(rating), 1), 0)::numeric(2,1) AS rating,
                  COUNT(*)::integer AS rating_count
             FROM order_feedback
            WHERE target_role = 'RIDER' AND target_user_id = $1 AND status = 'APPROVED'
         )
         UPDATE rider_profiles AS rp
            SET rating = stats.rating, rating_count = stats.rating_count
           FROM stats
          WHERE rp.user_id = $1`,
        [target.userId],
      );
    }
    // customer_profiles has no rating aggregate, so CUSTOMER needs no update.
  }

  private presentEligibleTarget(
    order: OrderContext,
    targetRole: FeedbackTargetRole,
    review?: FeedbackRow,
  ) {
    const base = { targetRole, review: review ? this.presentOwnReview(review) : null };
    if (targetRole === "SHOP") {
      return {
        ...base,
        displayName: order.shop_name,
        rating: Number(order.shop_rating),
        ratingCount: order.shop_rating_count,
      };
    }
    if (targetRole === "RIDER") {
      return {
        ...base,
        displayName: order.rider_display_name || "Delivery partner",
        rating: order.rider_rating === null ? null : Number(order.rider_rating),
        ratingCount: order.rider_rating_count,
      };
    }
    return {
      ...base,
      displayName: order.customer_display_name || "Customer",
      rating: null,
      ratingCount: null,
    };
  }

  private presentOwnReview(review: FeedbackRow) {
    return {
      targetRole: review.target_role,
      rating: review.rating,
      comment: review.comment,
      status: review.status,
      moderationNote: review.moderation_note,
      moderatedAt: review.moderated_at?.toISOString() ?? null,
      createdAt: review.created_at.toISOString(),
      updatedAt: review.updated_at.toISOString(),
    };
  }

  private presentApprovedReview(review: ApprovedReviewRow) {
    return {
      reviewerRole: review.reviewer_role,
      reviewerDisplayName: review.reviewer_display_name,
      targetRole: review.target_role,
      rating: review.rating,
      comment: review.comment,
      status: review.status,
      createdAt: review.created_at.toISOString(),
      updatedAt: review.updated_at.toISOString(),
    };
  }

  private presentAdminReview(review: AdminFeedbackRow) {
    return {
      id: review.id,
      orderId: review.order_id,
      orderCode: review.order_code,
      reviewerUserId: review.reviewer_user_id,
      reviewerRole: review.reviewer_role,
      reviewerDisplayName: review.reviewer_display_name,
      targetRole: review.target_role,
      targetUserId: review.target_user_id,
      targetShopId: review.target_shop_id,
      targetDisplayName: review.target_display_name,
      rating: review.rating,
      comment: review.comment,
      status: review.status,
      moderatedBy: review.moderated_by,
      moderatedAt: review.moderated_at?.toISOString() ?? null,
      moderationNote: review.moderation_note,
      createdAt: review.created_at.toISOString(),
      updatedAt: review.updated_at.toISOString(),
    };
  }
}
