import { Module, forwardRef } from "@nestjs/common";
import { OrdersModule } from "../orders/orders.module";
import { OrderPaymentsController, PaymentsController } from "./payments.controller";
import { PaymentsService } from "./payments.service";
import { RazorpayService } from "./razorpay.service";
import { RazorpayWebhookController } from "./razorpay-webhook.controller";
import { RazorpayWebhookService } from "./razorpay-webhook.service";

@Module({
  imports: [forwardRef(() => OrdersModule)],
  controllers: [PaymentsController, OrderPaymentsController, RazorpayWebhookController],
  providers: [PaymentsService, RazorpayService, RazorpayWebhookService],
})
export class PaymentsModule {}
