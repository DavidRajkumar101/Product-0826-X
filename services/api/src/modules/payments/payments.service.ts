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
        return this.initializationResponse(order, payment.provider_order_id);
      }

      const providerOrder = await this.razorpay.createOrder({
        amountPaise: order.total_paise,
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

      return this.initializationResponse(order, providerOrder.id);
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
      providerPayment.amount !== order.total_paise
    ) {
      throw AppError.unprocessable(
        "payment_amount_mismatch",
        "Razorpay's captured amount does not match the order total",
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
    if (payment.amount_paise !== order.total_paise) {
      throw AppError.conflict(
        "payment_amount_mismatch",
        "Stored payment amount does not match the order total",
      );
    }
  }

  private initializationResponse(order: PaymentOrderRow, razorpayOrderId: string) {
    return {
      provider: "razorpay" as const,
      keyId: this.config.razorpayKeyId,
      razorpayOrderId,
      amountPaise: order.total_paise,
      currency: "INR" as const,
    };
  }
}
