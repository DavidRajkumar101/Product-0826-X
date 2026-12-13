import { Injectable } from "@nestjs/common";
import { assertTransition, canTransition, canUploadPod, LIVE_TRACKING_JOB_STATUSES, type Role } from "@nego/domain";
import type { PoolClient, QueryResultRow } from "pg";
import { AppError } from "../../common/errors";
import { RealtimeGateway } from "../../common/realtime.gateway";
import { Db } from "../../db/db.service";
import { LedgerService } from "../ledger/ledger.service";
import { MediaService } from "../media/media.service";
import { OrdersService } from "../orders/orders.service";
import { PushService } from "../push/push.service";
import { validatePhoto, type UploadedPhotoFile } from "../customer/photo";

interface JobRow {
  id: string;
  order_id: string;
  status: string;
  rider_id: string | null;
  payout_paise: number;
  distance_m: number;
  accepted_at: Date | null;
  picked_up_at: Date | null;
  delivered_at: Date | null;
}

const ACTIVE_JOB_STATUSES = [...LIVE_TRACKING_JOB_STATUSES];

async function one<T extends QueryResultRow>(client: PoolClient, sql: string, params: unknown[]): Promise<T | undefined> {
  const result = await client.query<T>(sql, params);
  return result.rows[0];
}

@Injectable()
export class DeliveryService {
  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly ledger: LedgerService,
    private readonly realtime: RealtimeGateway,
    private readonly media: MediaService,
    private readonly push: PushService,
  ) {}

  /** Proof-of-delivery photo, only once the rider is at the customer's door. */
  async uploadPod(jobId: string, riderId: string, file: UploadedPhotoFile | undefined) {
    const { bytes, mime } = validatePhoto(file);
    return this.db.tx(async (client) => {
      const job = await one<{ id: string; order_id: string; rider_id: string; status: string }>(
        client,
        "SELECT id, order_id, rider_id, status FROM delivery_jobs WHERE id = $1 FOR UPDATE",
        [jobId],
      );
      if (!job) throw AppError.notFound("job_not_found", "Delivery job not found");
      if (job.rider_id !== riderId) {
        throw AppError.forbidden("not_your_job", "Only the assigned rider can upload POD");
      }
      if (!canUploadPod(job.status)) {
        throw AppError.conflict("pod_not_allowed", "POD photo is captured when you arrive at the customer", {
          status: job.status,
        });
      }
      const photoKey = await this.media.store("pod", bytes, mime);
      await client.query(
        `UPDATE delivery_jobs
            SET pod_photo_key = $2, pod_photo = $3, pod_photo_mime = $4, pod_photo_at = now()
          WHERE id = $1`,
        [jobId, photoKey, this.media.driver === "db" ? bytes : null, mime],
      );
      const order = await one<{ customer_id: string; shop_id: string }>(
        client,
        "SELECT customer_id, shop_id FROM orders WHERE id = $1",
        [job.order_id],
      );
      return { jobId: job.id, orderId: job.order_id, customerId: order?.customer_id, shopId: order?.shop_id, photoKey };
    }).then((result) => {
      const payload = { orderId: result.orderId, jobId: result.jobId };
      if (result.customerId) {
        this.realtime.emitToCustomer(result.customerId, "pod.uploaded", payload);
        void this.push.notifyUser(result.customerId, {
          title: "Your order was delivered 📸",
          body: "Your rider left a proof-of-delivery photo.",
          data: { orderId: result.orderId, screen: "order" },
        });
      }
      if (result.shopId) this.realtime.emitToShop(result.shopId, "pod.uploaded", payload);
      return { ok: true, orderId: result.orderId, jobId: result.jobId };
    });
  }

  async setAvailability(riderId: string, isOnline: boolean) {
    const updated = await this.db.one<{ user_id: string; is_online: boolean; kyc_status: string }>(
      `UPDATE rider_profiles SET is_online = $2
        WHERE user_id = $1 AND ($2 = false OR kyc_status = 'APPROVED')
        RETURNING user_id, is_online, kyc_status`,
      [riderId, isOnline],
    );
    if (!updated) {
      const rider = await this.db.one("SELECT user_id FROM rider_profiles WHERE user_id = $1", [riderId]);
      if (!rider) throw AppError.notFound("rider_profile_missing", "Rider profile not found");
      throw AppError.forbidden("rider_not_approved", "Admin approval is required before going online");
    }
    this.realtime.setRiderEligibility(riderId, updated.kyc_status === "APPROVED" && updated.is_online);
    return updated;
  }

  async availableJobs(riderId: string) {
    const rider = await this.db.one<{ kyc_status: string; is_online: boolean }>(
      "SELECT kyc_status, is_online FROM rider_profiles WHERE user_id = $1",
      [riderId],
    );
    if (!rider) throw AppError.notFound("rider_profile_missing", "Rider profile not found");
    const rows = rider.kyc_status === "APPROVED" && rider.is_online ? await this.db.query(
      `SELECT j.id, j.payout_paise, j.distance_m, j.status, j.created_at,
              o.id AS order_id, o.code, o.total_paise, o.items_total_paise,
              s.name AS shop_name, s.area AS shop_area, s.lat AS shop_lat, s.lng AS shop_lng,
              o.delivery_area AS drop_area,
              (SELECT count(*)::int FROM order_items oi WHERE oi.order_id = o.id) AS item_count
         FROM delivery_jobs j
         JOIN orders o ON o.id = j.order_id
         JOIN shops s ON s.id = o.shop_id
        WHERE j.status = 'OFFERED'
          AND j.rider_id IS NULL
          AND o.status IN ('CONFIRMED','SHOP_ACCEPTED','PREPARING','READY_FOR_PICKUP')
        ORDER BY j.payout_paise DESC, j.created_at ASC
        LIMIT 30`,
      [],
    ) : [];
    const mine = await this.db.query(
      `SELECT j.id, j.status, j.payout_paise, j.distance_m, o.id AS order_id, o.code, o.status AS order_status,
              s.name AS shop_name, o.delivery_area AS drop_area
         FROM delivery_jobs j
         JOIN orders o ON o.id = j.order_id
         JOIN shops s ON s.id = o.shop_id
        WHERE j.rider_id = $1 AND j.status = ANY($2::text[])
        ORDER BY j.created_at DESC`,
      [riderId, [...ACTIVE_JOB_STATUSES]],
    );
    return { available: rows, active: mine };
  }

  async acceptJob(jobId: string, riderId: string) {
    const outcome = await this.db.tx(async (client) => {
      const rider = await client.query<{ is_online: boolean; kyc_status: string }>(
        "SELECT is_online, kyc_status FROM rider_profiles WHERE user_id = $1 FOR UPDATE",
        [riderId],
      );
      if (rider.rowCount === 0) {
        throw AppError.forbidden("rider_profile_missing", "Complete rider onboarding first");
      }
      if (rider.rows[0]!.kyc_status !== "APPROVED") {
        throw AppError.forbidden("rider_not_approved", "Admin approval is required before accepting jobs");
      }
      if (!rider.rows[0]!.is_online) {
        throw AppError.conflict("rider_offline", "Go online before accepting jobs");
      }
      const active = await client.query(
        "SELECT 1 FROM delivery_jobs WHERE rider_id = $1 AND status = ANY($2::text[])",
        [riderId, [...ACTIVE_JOB_STATUSES]],
      );
      if (active.rowCount && active.rowCount > 0) {
        throw AppError.conflict(
          "active_job_exists",
          "Finish your current delivery before accepting another",
        );
      }

      // Audit fix V1: lock the order BEFORE claiming the job, and refuse jobs
      // whose order is no longer live (cancelled/refunded/delivered). Claiming
      // first could leave a rider heading to the shop for a dead order.
      const jobRow = await client.query<{ order_id: string }>(
        "SELECT order_id FROM delivery_jobs WHERE id = $1 AND status = 'OFFERED' AND rider_id IS NULL FOR UPDATE",
        [jobId],
      );
      if (jobRow.rowCount === 0) {
        throw AppError.conflict("job_unavailable", "This job was already taken");
      }
      const order = await client.query<{ id: string; customer_id: string; shop_id: string; status: string }>(
        "SELECT id, customer_id, shop_id, status FROM orders WHERE id = $1 FOR UPDATE",
        [jobRow.rows[0]!.order_id],
      );
      const row = order.rows[0]!;
      if (!["CONFIRMED", "SHOP_ACCEPTED", "PREPARING", "READY_FOR_PICKUP"].includes(row.status)) {
        throw AppError.conflict("order_not_live", `This order is no longer available (${row.status.toLowerCase()})`);
      }

      const job = await client.query<JobRow>(
        `UPDATE delivery_jobs
            SET status = 'HEADING_TO_SHOP', rider_id = $2, accepted_at = now(), updated_at = now()
          WHERE id = $1 AND status = 'OFFERED' AND rider_id IS NULL
          RETURNING *`,
        [jobId, riderId],
      );
      if (job.rowCount === 0) {
        throw AppError.conflict("job_unavailable", "This job was already taken");
      }
      const accepted = job.rows[0]!;

      if (canTransition("order", row.status, "RIDER_ASSIGNED")) {
        await client.query("UPDATE orders SET status = 'RIDER_ASSIGNED' WHERE id = $1", [row.id]);
        await client.query(
          `INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role)
           VALUES ($1,$2,'RIDER_ASSIGNED',$3,'SYSTEM')`,
          [row.id, row.status, riderId],
        );
      }
      return { job: accepted, order: row };
    });

    this.realtime.emitToCustomer(outcome.order.customer_id, "rider.job.accepted", {
      orderId: outcome.order.id,
      jobId: outcome.job.id,
      status: "HEADING_TO_SHOP",
    });
    this.realtime.emitToShop(outcome.order.shop_id, "rider.job.accepted", {
      orderId: outcome.order.id,
      jobId: outcome.job.id,
    });
    return { job: outcome.job, orderId: outcome.order.id };
  }

  async arriveAtShop(jobId: string, riderId: string) {
    // Audit fix V2: compare-and-swap on the job row inside a tx — a concurrent
    // or retried call can no longer regress the job status.
    await this.db.tx(async (client) => {
      const locked = await client.query<JobRow>(
        "SELECT * FROM delivery_jobs WHERE id = $1 FOR UPDATE",
        [jobId],
      );
      const job = locked.rows[0];
      if (!job) throw AppError.notFound("job_not_found", "Delivery job not found");
      if (job.rider_id !== riderId) {
        throw AppError.forbidden("job_not_yours", "This delivery is assigned to another rider");
      }
      if (!canTransition("delivery", job.status, "ARRIVED_AT_SHOP")) {
        throw AppError.conflict("invalid_job_state", `Job is ${job.status.toLowerCase()}`);
      }
      const updated = await client.query(
        `UPDATE delivery_jobs SET status = 'ARRIVED_AT_SHOP', updated_at = now()
          WHERE id = $1 AND status = $2 RETURNING id`,
        [jobId, job.status],
      );
      if (updated.rowCount === 0) {
        throw AppError.conflict("invalid_job_state", "Job status changed concurrently");
      }
    });
    return this.jobDetail(jobId, riderId);
  }

  async pickup(jobId: string, riderId: string, otp: string) {
    const job = await this.assertOwnedJob(jobId, riderId);
    if (!["ACCEPTED", "HEADING_TO_SHOP", "ARRIVED_AT_SHOP"].includes(job.status)) {
      throw AppError.conflict("invalid_job_state", `Job is ${job.status.toLowerCase()}`);
    }
    const valid = await this.orders.verifyPickupCode(job.order_id, otp);
    if (!valid) throw AppError.badRequest("pickup_otp_invalid", "Pickup code does not match");

    const order = await this.db.tx(async (client) => {
      const orderResult = await client.query<{
        id: string;
        customer_id: string;
        shop_id: string;
        status: string;
      }>("SELECT id, customer_id, shop_id, status FROM orders WHERE id = $1 FOR UPDATE", [
        job.order_id,
      ]);
      const row = orderResult.rows[0];
      if (!row) throw AppError.notFound("order_not_found", "Order not found");

      // The rider may reach the shop before the merchant marks the order ready.
      // In that case the system tightly chains READY_FOR_PICKUP -> RIDER_ASSIGNED
      // -> PICKED_UP so the recorded timeline still follows the state machine.
      if (row.status === "READY_FOR_PICKUP") {
        assertTransition("order", row.status, "RIDER_ASSIGNED", "SYSTEM");
        await client.query("UPDATE orders SET status = 'RIDER_ASSIGNED' WHERE id = $1", [row.id]);
        await client.query(
          `INSERT INTO order_events (order_id, from_status, to_status, actor_role)
           VALUES ($1,'READY_FOR_PICKUP','RIDER_ASSIGNED','SYSTEM')`,
          [row.id],
        );
      } else if (row.status !== "RIDER_ASSIGNED") {
        throw AppError.conflict(
          "order_not_ready",
          `The shop has not released this order yet (${row.status.toLowerCase()})`,
        );
      }

      assertTransition("order", "RIDER_ASSIGNED", "PICKED_UP", "RIDER");
      assertTransition("delivery", job.status, "PICKED_UP", "RIDER");
      const jobUpdated = await client.query(
        "UPDATE delivery_jobs SET status = 'PICKED_UP', picked_up_at = now() WHERE id = $1 AND status = $2",
        [jobId, job.status],
      );
      if (jobUpdated.rowCount === 0) {
        throw AppError.conflict("invalid_job_state", "Job status changed concurrently");
      }
      await client.query("UPDATE orders SET status = 'PICKED_UP' WHERE id = $1", [row.id]);
      await client.query(
        `INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role)
         VALUES ($1,'RIDER_ASSIGNED','PICKED_UP',$2,'RIDER')`,
        [row.id, riderId],
      );
      return { ...row, status: "PICKED_UP" };
    });

    this.realtime.emitToCustomer(order.customer_id, "order.picked_up", {
      orderId: order.id,
      status: "PICKED_UP",
    });
    this.realtime.emitToShop(order.shop_id, "order.picked_up", { orderId: order.id });
    return this.jobDetail(jobId, riderId);
  }

  /** Rider leaves the shop: PICKED_UP -> OUT_FOR_DELIVERY. */
  async startDelivery(jobId: string, riderId: string) {
    const job = await this.assertOwnedJob(jobId, riderId);
    if (job.status !== "PICKED_UP") {
      throw AppError.conflict("invalid_job_state", `Job is ${job.status.toLowerCase()}`);
    }

    const order = await this.db.tx(async (client) => {
      const orderResult = await client.query<{
        id: string;
        customer_id: string;
        shop_id: string;
      }>(
        `UPDATE orders SET status = 'OUT_FOR_DELIVERY', updated_at = now()
          WHERE id = $1 AND status = 'PICKED_UP' RETURNING id, customer_id, shop_id`,
        [job.order_id],
      );
      const row = orderResult.rows[0];
      if (!row) throw AppError.conflict("invalid_order_state", "Order is not picked up");
      assertTransition("order", "PICKED_UP", "OUT_FOR_DELIVERY", "RIDER");
      assertTransition("delivery", "PICKED_UP", "HEADING_TO_CUSTOMER", "RIDER");
      const jobUpdated = await client.query(
        "UPDATE delivery_jobs SET status = 'HEADING_TO_CUSTOMER', updated_at = now() WHERE id = $1 AND status = 'PICKED_UP'",
        [jobId],
      );
      if (jobUpdated.rowCount === 0) {
        throw AppError.conflict("invalid_job_state", "Job status changed concurrently");
      }
      await client.query(
        `INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role)
         VALUES ($1,'PICKED_UP','OUT_FOR_DELIVERY',$2,'RIDER')`,
        [row.id, riderId],
      );
      return row;
    });

    this.realtime.emitToCustomer(order.customer_id, "order.out_for_delivery", {
      orderId: order.id,
      status: "OUT_FOR_DELIVERY",
    });
    return this.jobDetail(jobId, riderId);
  }

  async deliver(jobId: string, riderId: string, otp: string) {
    const job = await this.assertOwnedJob(jobId, riderId);
    if (!["HEADING_TO_CUSTOMER", "ARRIVED_AT_CUSTOMER"].includes(job.status)) {
      throw AppError.conflict("invalid_job_state", `Job is ${job.status.toLowerCase()}`);
    }
    const valid = await this.orders.verifyDeliveryCode(job.order_id, otp);
    if (!valid) throw AppError.badRequest("delivery_otp_invalid", "Delivery code does not match");

    const order = await this.db.tx(async (client) => {
      const orderResult = await client.query<{
        id: string;
        customer_id: string;
        shop_id: string;
      }>(
        `UPDATE orders SET status = 'DELIVERED', delivered_at = now(), updated_at = now()
          WHERE id = $1 AND status = 'OUT_FOR_DELIVERY' RETURNING id, customer_id, shop_id`,
        [job.order_id],
      );
      const row = orderResult.rows[0];
      if (!row) throw AppError.conflict("invalid_order_state", "Order is not out for delivery");

      assertTransition("order", "OUT_FOR_DELIVERY", "DELIVERED", "RIDER");
      if (job.status === "HEADING_TO_CUSTOMER") {
        assertTransition("delivery", "HEADING_TO_CUSTOMER", "ARRIVED_AT_CUSTOMER", "RIDER");
      }
      assertTransition("delivery", "ARRIVED_AT_CUSTOMER", "DELIVERED", "RIDER");

      const jobUpdated = await client.query(
        `UPDATE delivery_jobs SET status = 'DELIVERED', delivered_at = now(), updated_at = now()
          WHERE id = $1 AND status = $2`,
        [jobId, job.status],
      );
      if (jobUpdated.rowCount === 0) {
        throw AppError.conflict("invalid_job_state", "Job status changed concurrently");
      }
      await client.query(
        `INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role)
         VALUES ($1,'OUT_FOR_DELIVERY','DELIVERED',$2,'RIDER')`,
        [row.id, riderId],
      );
      return row;
    });

    this.realtime.emitToCustomer(order.customer_id, "order.delivered", {
      orderId: order.id,
      status: "DELIVERED",
    });
    this.realtime.emitToShop(order.shop_id, "order.delivered", { orderId: order.id });

    await this.orders.completeDelivered(order.id);
    return this.jobDetail(jobId, riderId);
  }

  async updateLocation(riderId: string, lat: number, lng: number) {
    await this.db.query(
      `UPDATE rider_profiles
          SET current_lat = $2, current_lng = $3, last_location_at = now()
        WHERE user_id = $1`,
      [riderId, lat, lng],
    );
    const active = await this.db.one<{ order_id: string; customer_id: string; shop_id: string; job_id: string; status: string }>(
      `SELECT j.id AS job_id, j.order_id, o.customer_id, o.shop_id, j.status
         FROM delivery_jobs j JOIN orders o ON o.id = j.order_id
        WHERE j.rider_id = $1 AND j.status = ANY($2::text[])
        ORDER BY j.created_at DESC LIMIT 1`,
      [riderId, [...ACTIVE_JOB_STATUSES]],
    );
    if (active) {
      // Once a rider has accepted, both order participants (customer and shop
      // owner) get the live position for the whole journey, shop-bound included.
      const payload = { orderId: active.order_id, jobId: active.job_id, lat, lng };
      this.realtime.emitToCustomer(active.customer_id, "rider.location.updated", payload);
      this.realtime.emitToShop(active.shop_id, "rider.location.updated", payload);
    }
    return { ok: true, tracking: Boolean(active) };
  }

  async earnings(riderId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekStart = new Date(today.getTime() - 6 * 86_400_000);
    const [all, todayRows, weekRows] = await Promise.all([
      this.ledger.riderEarnings(riderId),
      this.ledger.riderEarnings(riderId, today.toISOString()),
      this.ledger.riderEarnings(riderId, weekStart.toISOString()),
    ]);
    return {
      lifetimePaise: all.totalPaise,
      jobs: all.jobCount,
      todayPaise: todayRows.totalPaise,
      todayJobs: todayRows.jobCount,
      weekPaise: weekRows.totalPaise,
      weekJobs: weekRows.jobCount,
      recent: all.entries.slice(0, 20),
    };
  }

  /** Rider insights: tips, hourly demand, acceptance funnel (last 30 days). */
  async insights(riderId: string) {
    const tips = await this.db.one<{ tips: string; tipped_jobs: string }>(
      `SELECT COALESCE(sum(tip_paise), 0)::text AS tips, count(*) FILTER (WHERE tip_paise > 0)::text AS tipped_jobs
         FROM delivery_jobs WHERE rider_id = $1 AND status = 'DELIVERED'`,
      [riderId],
    );
    const hourly = await this.db.query<{ hour: number; jobs: string; earnings_paise: string }>(
      `SELECT extract(hour from j.delivered_at)::int AS hour, count(*)::text AS jobs,
              sum(j.payout_paise + j.tip_paise)::text AS earnings_paise
         FROM delivery_jobs j
        WHERE j.rider_id = $1 AND j.status = 'DELIVERED' AND j.delivered_at > now() - interval '30 days'
        GROUP BY hour ORDER BY hour`,
      [riderId],
    );
    const funnel = await this.db.one<{ offered: string; accepted: string; delivered: string; avg_rating: string | null }>(
      `SELECT count(*)::text AS offered,
              count(*) FILTER (WHERE status <> 'OFFERED' AND status <> 'EXPIRED')::text AS accepted,
              count(*) FILTER (WHERE status = 'DELIVERED')::text AS delivered,
              (SELECT avg(rating)::text FROM order_feedback WHERE target_role = 'RIDER' AND target_user_id = $1 AND status = 'APPROVED') AS avg_rating
         FROM delivery_jobs WHERE rider_id = $1 AND offered_at > now() - interval '30 days'`,
      [riderId],
    );
    const offered = Number(funnel?.offered ?? 0);
    const accepted = Number(funnel?.accepted ?? 0);
    return {
      tipsPaise: Number(tips?.tips ?? 0),
      tippedJobs: Number(tips?.tipped_jobs ?? 0),
      hourly: hourly.map((row) => ({
        hour: row.hour,
        jobs: Number(row.jobs),
        earningsPaise: Number(row.earnings_paise),
      })),
      funnel: {
        offered,
        accepted,
        delivered: Number(funnel?.delivered ?? 0),
        acceptanceRate: offered > 0 ? accepted / offered : 0,
        avgRating: funnel?.avg_rating == null ? null : Number(funnel.avg_rating),
      },
    };
  }

  async jobDetail(jobId: string, riderId: string) {
    const job = await this.db.one(
      `SELECT j.*, o.code AS order_code, o.status AS order_status, o.total_paise,
              s.name AS shop_name, s.address_line AS shop_address, s.area AS shop_area,
              o.delivery_line1 AS drop_line, o.delivery_line2 AS drop_line2, o.delivery_area AS drop_area,
              o.delivery_lat AS drop_lat, o.delivery_lng AS drop_lng,
              o.delivery_instructions, o.recipient_name, o.recipient_phone
         FROM delivery_jobs j
         JOIN orders o ON o.id = j.order_id
         JOIN shops s ON s.id = o.shop_id
        WHERE j.id = $1 AND j.rider_id = $2`,
      [jobId, riderId],
    );
    if (!job) throw AppError.notFound("job_not_found", "Assigned delivery job not found");
    return job;
  }

  private async assertOwnedJob(jobId: string, riderId: string): Promise<JobRow> {
    const job = await this.db.one<JobRow>("SELECT * FROM delivery_jobs WHERE id = $1", [jobId]);
    if (!job) throw AppError.notFound("job_not_found", "Delivery job not found");
    if (job.rider_id !== riderId) {
      throw AppError.forbidden("job_not_yours", "This delivery is assigned to another rider");
    }
    return job;
  }

  /** Used by the admin dashboard. */
  async activeJobCount(): Promise<number> {
    const row = await this.db.one<{ count: string }>(
      "SELECT count(*)::text AS count FROM delivery_jobs WHERE status = ANY($1::text[])",
      [[...ACTIVE_JOB_STATUSES]],
    );
    return Number(row?.count ?? 0);
  }

  roleFor(): Role {
    return "RIDER";
  }
}
