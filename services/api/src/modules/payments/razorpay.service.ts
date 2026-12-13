import { Injectable, Logger } from "@nestjs/common";
import { AppError } from "../../common/errors";
import { AppConfig } from "../../config/app-config";

const REQUEST_TIMEOUT_MS = 10_000;

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
}

export interface RazorpayPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);

  constructor(private readonly config: AppConfig) {}

  async createOrder(input: {
    amountPaise: number;
    receipt: string;
  }): Promise<RazorpayOrder> {
    const order = await this.request<RazorpayOrder>(
      "/orders",
      {
        method: "POST",
        body: JSON.stringify({
          amount: input.amountPaise,
          currency: "INR",
          receipt: input.receipt,
        }),
      },
      "razorpay_order_failed",
      "Could not create a Razorpay order",
    );

    if (
      typeof order.id !== "string" ||
      order.id.length === 0 ||
      order.amount !== input.amountPaise ||
      order.currency !== "INR"
    ) {
      throw new AppError(
        "razorpay_invalid_response",
        "Razorpay returned an invalid order response",
        502,
      );
    }
    return order;
  }

  /** Issue a full refund for a captured payment. Idempotent at our layer:
   *  callers only invoke this once per payment (status CAS below). */
  async refundPayment(paymentId: string, amountPaise: number): Promise<{ id: string; status: string }> {
    const refund = await this.request<{ id: string; status: string }>(
      `/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: "POST",
        body: JSON.stringify({ amount: amountPaise }),
      },
      "razorpay_refund_failed",
      "Could not refund the Razorpay payment",
    );
    if (typeof refund.id !== "string" || refund.id.length === 0) {
      throw new AppError(
        "razorpay_invalid_response",
        "Razorpay returned an invalid refund response",
        502,
      );
    }
    return refund;
  }

  async fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    const payment = await this.request<RazorpayPayment>(
      `/payments/${encodeURIComponent(paymentId)}`,
      { method: "GET" },
      "razorpay_payment_fetch_failed",
      "Could not fetch the Razorpay payment",
    );
    if (payment.id !== paymentId) {
      throw new AppError(
        "razorpay_invalid_response",
        "Razorpay returned a different payment id",
        502,
      );
    }
    return payment;
  }

  private async request<T>(
    path: string,
    init: { method: "GET" | "POST"; body?: string },
    failureCode: string,
    failureMessage: string,
  ): Promise<T> {
    if (!this.config.razorpayEnabled) {
      throw new AppError(
        "payment_not_configured",
        "Razorpay payments are not configured",
        503,
      );
    }

    const authorization = Buffer.from(
      `${this.config.razorpayKeyId}:${this.config.razorpayKeySecret}`,
      "utf8",
    ).toString("base64");

    let response: Response;
    try {
      response = await fetch(`${this.config.razorpayApiBase}${path}`, {
        ...init,
        headers: {
          authorization: `Basic ${authorization}`,
          ...(init.body ? { "content-type": "application/json" } : {}),
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`${failureCode}: ${(error as Error).message}`);
      throw new AppError(failureCode, failureMessage, 502);
    }

    if (!response.ok) {
      // Do not log or return provider response bodies: they can contain customer
      // payment metadata. The HTTP status is sufficient for operational triage.
      this.logger.warn(`${failureCode}: provider returned HTTP ${response.status}`);
      throw new AppError(failureCode, failureMessage, 502);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new AppError(
        "razorpay_invalid_response",
        "Razorpay returned malformed JSON",
        502,
      );
    }
  }
}
