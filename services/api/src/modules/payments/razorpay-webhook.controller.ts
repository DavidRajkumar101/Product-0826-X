import { Body, Controller, Headers, HttpCode, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../../common/auth";
import { RazorpayWebhookService } from "./razorpay-webhook.service";

@Controller("payments/razorpay")
export class RazorpayWebhookController {
  constructor(private readonly webhooks: RazorpayWebhookService) {}

  /** Public by route, but authenticated by the webhook-secret HMAC on every call. */
  @Public()
  @Post("webhook")
  @HttpCode(200)
  handle(
    @Req() request: Request & { rawBody?: Buffer },
    @Body() event: unknown,
    @Headers("x-razorpay-signature") signature?: string,
    @Headers("x-razorpay-event-id") eventId?: string,
  ) {
    return this.webhooks.handle({
      rawBody: request.rawBody,
      signature,
      eventId,
      event,
    });
  }
}
