import { Module } from "@nestjs/common";
import { KycModule } from "../kyc/kyc.module";
import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { MerchantController } from "./merchant.controller";
import { ShopsController } from "./shops.controller";

@Module({
  imports: [KycModule],
  controllers: [CatalogController, ShopsController, MerchantController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
