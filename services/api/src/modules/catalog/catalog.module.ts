import { Module } from "@nestjs/common";
import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { MerchantController } from "./merchant.controller";
import { ShopsController } from "./shops.controller";

@Module({
  controllers: [CatalogController, ShopsController, MerchantController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
