import { Module } from "@nestjs/common";
import { CouponsController, WalletController } from "./wallet.controller";
import { CouponsService, WalletService } from "./wallet.service";

@Module({
  controllers: [WalletController, CouponsController],
  providers: [WalletService, CouponsService],
  exports: [WalletService, CouponsService],
})
export class WalletModule {}
