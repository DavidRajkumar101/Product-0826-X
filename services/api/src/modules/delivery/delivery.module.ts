import { Module } from "@nestjs/common";
import { OrdersModule } from "../orders/orders.module";
import { DeliveryJobsController, RiderController } from "./delivery.controller";
import { DeliveryService } from "./delivery.service";

@Module({
  imports: [OrdersModule],
  controllers: [RiderController, DeliveryJobsController],
  providers: [DeliveryService],
  exports: [DeliveryService],
})
export class DeliveryModule {}
