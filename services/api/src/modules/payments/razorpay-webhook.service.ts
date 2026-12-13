import { createHmac, timingSafeEqual } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { AppError } from "../../common/errors";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";
import { OrdersService } from "../orders/orders.service";
import { RazorpayService } from "./razorpay.service";

interface WebhookPayment {
  id?: string;
  order_id?: string;
}

interface WebhookEvent {
  event?: string;
  payload?: { payment?: { entity?: WebhookPayment } };
}

interface Mapping {
  id: string;
  customer_id: string;
  status: string;
  payment_status: string;
  total_paise: number;
  /** payments.amount_paise — the provider-charged amount (total + tip − wallet). */
  amount_paise: number;
}

export function verifyWebhookSignature(secret: string, rawBody: Buffer, signature: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

@Injectable()
export class RazorpayWebhookService {
  private readonly logger = new Logger(RazorpayWebhookService.name);

  constructor(
    private readonly db: Db,
    private readonly config: AppConfig,
    private readonly razorpay: RazorpayService,
    private readonly orders: OrdersService,
  ) {}

  async handle(input: {
    rawBody?: Buffer;
    signature?: string;
    eventId?: string;
    event: unknown;
  }) {
    const secret = this.config.razorpayWebhookSecret.trim();
    if (!secret || !this.config.razorpayEnabled) {
      throw new AppError("webhook_not_configured", "Razorpay webhooks are not configured", 503);
    }
    if (!input.rawBody || !input.signature || !verifyWebhookSignature(secret, input.rawBody, input.signature)) {
      throw AppError.unauthorized("webhook_signature_invalid", "Razorpay webhook signature verification failed");
    }
    const eventId = input.eventId?.trim();
    if (!eventId || eventId.length > 255) {
      throw AppError.badRequest("webhook_event_id_required", "A valid X-Razorpay-Event-Id header is required");
    }
    const event = input.event as WebhookEvent;
    const eventType = event.event ?? "";
    if (!["payment.captured", "payment.failed"].includes(eventType)) {
      return { received: true, ignored: true };
    }
    const entity = event.payload?.payment?.entity;
    if (!entity?.id || !entity.order_id) {
      throw AppError.badRequest("webhook_payload_invalid", "The payment entity is missing its id or order id");
    }
    if (!(await this.claim(eventId, eventType, entity.id))) {
      return { received: true, duplicate: true };
    }

    try {
      const result = eventType === "payment.captured"
        ? await this.capture(entity.id, entity.order_id, eventId)
        : await this.fail(entity.order_id, eventId);
      return { received: true, ...result };
    } catch (error) {
      await this.db.query(
        `UPDATE payment_webhook_events
            SET status = 'FAILED', last_error = $2, processed_at = NULL WHERE event_id = $1`,
        [eventId, (error as Error).message.slice(0, 500)],
      );
      throw error;
    }
  }

  private async capture(paymentId: string, providerOrderId: string, eventId: string) {
    const mapping = await this.mapping(providerOrderId);
    const providerPayment = await this.razorpay.fetchPayment(paymentId);
    if (
      providerPayment.id !== paymentId ||
      providerPayment.order_id !== providerOrderId ||
      providerPayment.amount !== mapping.amount_paise ||
      providerPayment.currency !== "INR" ||
      providerPayment.status !== "captured"
    ) {
      throw AppError.unprocessable("webhook_payment_mismatch", "Captured payment failed server-side validation");
    }

    if (mapping.status === "CANCELLED" || mapping.status === "REFUNDED") {
      const message = "Captured payment arrived for a cancelled order; refund review required";
      await this.db.query(
        `UPDATE payment_webhook_events
            SET status = 'REVIEW_REQUIRED', last_error = $2, processed_at = now() WHERE event_id = $1`,
        [eventId, message],
      );
      this.logger.warn(`${message}: internal order ${mapping.id}`);
      return { reviewRequired: true };
    }

    await this.orders.finalizePaidOrder({
      orderId: mapping.id,
      customerId: mapping.customer_id,
      source: "RAZORPAY",
      providerOrderId,
      providerPaymentId: paymentId,
    });
    await this.markProcessed(eventId);
    return { confirmed: true };
  }

  private async fail(providerOrderId: string, eventId: string) {
    await this.mapping(providerOrderId);
    await this.db.query(
      `UPDATE payments SET status = 'FAILED', updated_at = now()
        WHERE provider_order_id = $1 AND status = 'PENDING'`,
      [providerOrderId],
    );
    await this.markProcessed(eventId);
    return { paymentFailed: true };
  }

  private async mapping(providerOrderId: string): Promise<Mapping> {
    const mapping = await this.db.one<Mapping>(
      `SELECT o.id, o.customer_id, o.status, o.payment_status, o.total_paise, p.amount_paise
         FROM payments p JOIN orders o ON o.id = p.order_id
        WHERE p.provider_order_id = $1`,
      [providerOrderId],
    );
    if (!mapping) throw AppError.notFound("payment_order_not_found", "No internal order matches this Razorpay order");
    return mapping;
  }

  private async claim(eventId: string, eventType: string, paymentId: string): Promise<boolean> {
    const inserted = await this.db.one(
      `INSERT INTO payment_webhook_events (event_id, event_type, provider_payment_id, status)
       VALUES ($1,$2,$3,'PROCESSING') ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
      [eventId, eventType, paymentId],
    );
    if (inserted) return true;
    const existing = await this.db.one<{ status: string; received_at: Date }>(
      "SELECT status, received_at FROM payment_webhook_events WHERE event_id = $1",
      [eventId],
    );
    if (!existing || existing.status === "PROCESSED" || existing.status === "REVIEW_REQUIRED") return false;
    if (existing.status === "PROCESSING" && Date.now() - existing.received_at.getTime() < 5 * 60_000) return false;
    await this.db.query(
      `UPDATE payment_webhook_events
          SET status = 'PROCESSING', received_at = now(), processed_at = NULL, last_error = NULL
        WHERE event_id = $1`,
      [eventId],
    );
    return true;
  }

  private async markProcessed(eventId: string): Promise<void> {
    await this.db.query(
      `UPDATE payment_webhook_events
          SET status = 'PROCESSED', processed_at = now(), last_error = NULL WHERE event_id = $1`,
      [eventId],
    );
  }
}
