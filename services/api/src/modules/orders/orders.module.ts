import { Module } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";
import { WalletModule } from "../wallet/wallet.module";
import {
  MerchantOrdersController,
  OrderCodesController,
  OrdersController,
  RiderOrdersController,
} from "./orders.controller";
import { OrdersService } from "./orders.service";
import { OsrmService } from "./osrm.service";

@Module({
  imports: [CatalogModule, WalletModule],
  controllers: [
    OrdersController,
    OrderCodesController,
    MerchantOrdersController,
    RiderOrdersController,
  ],
  providers: [OrdersService, OsrmService],
  exports: [OrdersService],
})
export class OrdersModule {}
