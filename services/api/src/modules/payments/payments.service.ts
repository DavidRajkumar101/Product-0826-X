import { Inject, Injectable, forwardRef } from "@nestjs/common";
import type { PoolClient } from "pg";
import { AppError } from "../../common/errors";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";
import { OrdersService } from "../orders/orders.service";
import { verifyRazorpaySignature } from "./razorpay-signature";
import { RazorpayService } from "./razorpay.service";

interface PaymentOrderRow {
  id: string;
  customer_id: string;
  status: string;
  total_paise: number;
  payment_method: string;
  payment_status: string;
}

interface PaymentRow {
  id: string;
  order_id: string;
  provider: string;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  amount_paise: number;
  status: string;
}

export interface RazorpayVerificationInput {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly db: Db,
    private readonly config: AppConfig,
    private readonly razorpay: RazorpayService,
    @Inject(forwardRef(() => OrdersService))
    private readonly orders: OrdersService,
  ) {}

  customerConfig() {
    return {
      razorpayEnabled: this.config.razorpayEnabled,
      demoMode: this.config.paymentsDemoMode,
    };
  }

  async initializeRazorpay(orderId: string, customerId: string) {
    this.assertConfigured();

    return this.db.tx(async (client) => {
      // This short, independent payment transaction serializes initializers for
      // one order. Provider I/O is never part of the inventory checkout
      // transaction, and the Razorpay client applies a hard timeout.
      const order = await this.lockOrder(client, orderId, customerId);
      const payment = await this.lockPayment(client, orderId);
      this.assertCanInitialize(order, payment);

      if (payment.provider_order_id) {
        return this.initializationResponse(payment.amount_paise, payment.provider_order_id);
      }

      // Audit fix O2: the provider amount is the stored payments.amount_paise
      // (= order total + tip − wallet debit, computed under lock at checkout).
      const providerOrder = await this.razorpay.createOrder({
        amountPaise: payment.amount_paise,
        receipt: order.id,
      });
      const stored = await client.query(
        `UPDATE payments
            SET provider = 'razorpay', provider_order_id = $2, updated_at = now()
          WHERE id = $1 AND order_id = $3 AND provider_order_id IS NULL
          RETURNING id`,
        [payment.id, providerOrder.id, orderId],
      );
      if (stored.rowCount !== 1) {
        throw AppError.conflict(
          "payment_initialization_conflict",
          "Payment initialization changed concurrently; retry with the stored Razorpay order",
        );
      }

      return this.initializationResponse(payment.amount_paise, providerOrder.id);
    });
  }

  async verifyRazorpay(
    orderId: string,
    customerId: string,
    input: RazorpayVerificationInput,
  ) {
    this.assertConfigured();

    // This is an early validation snapshot. The shared finalizer repeats every
    // ownership/reference/state check under row locks before changing anything.
    const order = await this.db.one<PaymentOrderRow>(
      `SELECT id, customer_id, status, total_paise, payment_method, payment_status
         FROM orders WHERE id = $1`,
      [orderId],
    );
    if (!order) throw AppError.notFound("order_not_found", "Order not found");
    if (order.customer_id !== customerId) {
      throw AppError.forbidden("order_not_yours", "This order belongs to another customer");
    }
    const payment = await this.db.one<PaymentRow>(
      `SELECT id, order_id, provider, provider_order_id, provider_payment_id,
              amount_paise, status
         FROM payments WHERE order_id = $1
         ORDER BY created_at DESC LIMIT 1`,
      [orderId],
    );
    if (!payment) throw AppError.notFound("payment_not_found", "Payment not found");
    if (payment.provider_order_id !== input.razorpay_order_id) {
      throw AppError.conflict(
        "payment_order_mismatch",
        "The Razorpay order does not match this order's initialized payment",
      );
    }
    if (
      !verifyRazorpaySignature(
        this.config.razorpayKeySecret,
        input.razorpay_order_id,
        input.razorpay_payment_id,
        input.razorpay_signature,
      )
    ) {
      throw AppError.badRequest(
        "payment_signature_invalid",
        "Razorpay payment signature verification failed",
      );
    }

    const providerPayment = await this.razorpay.fetchPayment(input.razorpay_payment_id);
    if (providerPayment.order_id !== input.razorpay_order_id) {
      throw AppError.unprocessable(
        "payment_order_mismatch",
        "Razorpay's payment belongs to a different provider order",
      );
    }
    if (
      !Number.isSafeInteger(providerPayment.amount) ||
      providerPayment.amount !== payment.amount_paise
    ) {
      throw AppError.unprocessable(
        "payment_amount_mismatch",
        "Razorpay's captured amount does not match the amount due for this order",
      );
    }
    if (providerPayment.currency !== "INR") {
      throw AppError.unprocessable(
        "payment_currency_mismatch",
        "Razorpay's payment currency is not INR",
      );
    }
    if (providerPayment.status !== "captured") {
      throw AppError.unprocessable(
        "payment_not_captured",
        "Razorpay's payment is not captured",
      );
    }

    const finalized = await this.orders.finalizePaidOrder({
      orderId,
      customerId,
      source: "RAZORPAY",
      providerOrderId: input.razorpay_order_id,
      providerPaymentId: input.razorpay_payment_id,
    });
    return this.orders.orderDetail(finalized.order.id, {
      id: customerId,
      role: "CUSTOMER",
    });
  }

  private assertConfigured(): void {
    if (!this.config.razorpayEnabled) {
      throw new AppError(
        "payment_not_configured",
        "Razorpay payments are not configured",
        503,
      );
    }
  }

  private async lockOrder(
    client: PoolClient,
    orderId: string,
    customerId: string,
  ): Promise<PaymentOrderRow> {
    const result = await client.query<PaymentOrderRow>(
      `SELECT id, customer_id, status, total_paise, payment_method, payment_status
         FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    const order = result.rows[0];
    if (!order) throw AppError.notFound("order_not_found", "Order not found");
    if (order.customer_id !== customerId) {
      throw AppError.forbidden("order_not_yours", "This order belongs to another customer");
    }
    return order;
  }

  private async lockPayment(client: PoolClient, orderId: string): Promise<PaymentRow> {
    const result = await client.query<PaymentRow>(
      `SELECT id, order_id, provider, provider_order_id, provider_payment_id,
              amount_paise, status
         FROM payments WHERE order_id = $1
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [orderId],
    );
    const payment = result.rows[0];
    if (!payment) throw AppError.notFound("payment_not_found", "Payment not found");
    return payment;
  }

  private assertCanInitialize(order: PaymentOrderRow, payment: PaymentRow): void {
    if (order.payment_method === "COD") {
      throw AppError.conflict(
        "payment_method_not_online",
        "Cash on delivery does not use Razorpay",
      );
    }
    if (
      order.payment_status === "PAID" ||
      payment.status === "PAID" ||
      payment.provider_payment_id
    ) {
      throw AppError.conflict("order_already_paid", "This order already has a finalized payment");
    }
    if (order.status !== "AWAITING_PAYMENT" || order.payment_status !== "PENDING") {
      throw AppError.conflict("not_awaiting_payment", "This order is not waiting for payment");
    }
    // payments.amount_paise is the single source of truth for the provider
    // amount (set at checkout = total + tip − wallet debit, under row locks).
    if (!Number.isSafeInteger(payment.amount_paise) || payment.amount_paise <= 0) {
      throw AppError.conflict(
        "payment_amount_mismatch",
        "Stored payment amount is not a positive amount due for this order",
      );
    }
  }

  private initializationResponse(amountPaise: number, razorpayOrderId: string) {
    return {
      provider: "razorpay" as const,
      keyId: this.config.razorpayKeyId,
      razorpayOrderId,
      amountPaise,
      currency: "INR" as const,
    };
  }

  /**
   * Refund up to `amountPaise` of a provider-paid order (issue resolutions use
   * this; full-order cancels go through refundPaidOrder). The provider call
   * happens first; `refunded_paise` and the ledger are only updated after the
   * provider confirms, so accounting never claims money that did not move.
   * Returns the paise actually refunded.
   */
  async refundOrderPortion(orderId: string, amountPaise: number, reason: string): Promise<number> {
    const prep = await this.db.tx(async (client) => {
      const payment = await client.query<{
        id: string; provider: string; provider_payment_id: string | null;
        amount_paise: number; status: string; refunded_paise: number;
      }>(
        `SELECT id, provider, provider_payment_id, amount_paise, status, refunded_paise
           FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [orderId],
      );
      const p = payment.rows[0];
      if (!p || p.status !== "PAID") return { refund: 0 };
      const remaining = p.amount_paise - p.refunded_paise;
      const refund = Math.min(Math.max(Math.floor(amountPaise), 0), Math.max(remaining, 0));
      if (refund <= 0) return { refund: 0 };
      return {
        refund,
        paymentRowId: p.id,
        paymentId: p.provider === "razorpay" ? p.provider_payment_id : null,
      };
    });
    if (!prep.refund) return 0;

    // Real provider refunds call the gateway; demo/stub providers only need
    // the accounting update (no money leaves the process in dev/test).
    if (prep.paymentId) {
      await this.razorpay.refundPayment(prep.paymentId, prep.refund); // throws on failure
    }

    await this.db.tx(async (client) => {
      await client.query(
        `UPDATE payments SET refunded_paise = refunded_paise + $2, updated_at = now()
           WHERE id = $1 AND status = 'PAID'`,
        [prep.paymentRowId, prep.refund],
      );
      await client.query(
        `INSERT INTO ledger_entries (order_id, account, kind, amount_paise)
         VALUES ($1, 'CUSTOMER', 'REFUND_CREDIT', $2), ($1, 'SHOP', 'REFUND_DEBIT', $2)`,
        [orderId, prep.refund],
      );
    });
    return prep.refund;
  }

  /**
   * Refund a provider-paid order after it was cancelled (audit fix O1).
   * Runs after commit; flips the order CANCELLED-equivalent REFUND_PENDING →
   * REFUNDED on success, and back to CANCELLED on provider failure so the
   * refund can be retried/reviewed instead of stranding the order.
   */
  async refundPaidOrder(orderId: string): Promise<void> {
    const result = await this.db.tx(async (client) => {
      const order = await client.query<{
        id: string; customer_id: string; status: string; tip_paise: number; total_paise: number;
      }>(
        "SELECT id, customer_id, status, tip_paise, total_paise FROM orders WHERE id = $1 FOR UPDATE",
        [orderId],
      );
      const row = order.rows[0];
      if (!row || row.status !== "REFUND_PENDING") return { skipped: true as const };
      const payment = await client.query<{
        id: string; provider: string; provider_payment_id: string | null; amount_paise: number; status: string; refunded_paise: number;
      }>(
        `SELECT id, provider, provider_payment_id, amount_paise, status, refunded_paise
           FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [orderId],
      );
      const p = payment.rows[0];
      if (!p || p.status !== "PAID" || !p.provider_payment_id || p.provider !== "razorpay") {
        // Demo/wallet-only payments: nothing to refund at the provider, but the
        // accounting row still records the refund.
        if (p && p.status === "PAID") {
          await client.query(
            "UPDATE payments SET status = 'REFUNDED', refunded_paise = amount_paise, updated_at = now() WHERE id = $1",
            [p.id],
          );
        }
        await client.query(
          "UPDATE orders SET status = 'REFUNDED', updated_at = now() WHERE id = $1 AND status = 'REFUND_PENDING'",
          [orderId],
        );
        await client.query(
          `INSERT INTO order_events (order_id, from_status, to_status, actor_role)
           VALUES ($1,'REFUND_PENDING','REFUNDED','SYSTEM')`,
          [orderId],
        );
        return { skipped: true as const };
      }
      return { skipped: false as const, paymentId: p.provider_payment_id, amountPaise: p.amount_paise, paymentRowId: p.id };
    });

    if (result.skipped || !result.paymentId) return;

    try {
      await this.razorpay.refundPayment(result.paymentId, result.amountPaise);
    } catch (error) {
      // Leave the order in REFUND_PENDING for manual review/retry.
      throw AppError.internal(
        "provider_refund_failed",
        `Provider refund failed; order ${orderId} stays REFUND_PENDING: ${(error as Error).message}`,
      );
    }

    await this.db.tx(async (client) => {
      await client.query(
        `UPDATE payments SET status = 'REFUNDED', refunded_paise = amount_paise, updated_at = now()
           WHERE id = $1 AND status = 'PAID'`,
        [result.paymentRowId],
      );
      await client.query(
        "UPDATE orders SET status = 'REFUNDED', updated_at = now() WHERE id = $1 AND status = 'REFUND_PENDING'",
        [orderId],
      );
      await client.query(
        `INSERT INTO order_events (order_id, from_status, to_status, actor_role)
         VALUES ($1,'REFUND_PENDING','REFUNDED','SYSTEM')`,
        [orderId],
      );
    });
  }
}
