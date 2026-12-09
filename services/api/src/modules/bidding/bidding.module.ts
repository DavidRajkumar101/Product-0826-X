import { Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";
import { BiddingController, MerchantBiddingController } from "./bidding.controller";
import { BiddingService } from "./bidding.service";

/** Sweeps expired requests/offers. Replace with BullMQ when Redis is present. */
@Injectable()
export class ExpirySweeper implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExpirySweeper.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly bidding: BiddingService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      this.bidding
        .sweepExpired()
        .then((result) => {
          if (result.requests || result.offers) {
            this.logger.log(`expired ${result.requests} requests, ${result.offers} offers`);
          }
        })
        .catch((error: Error) => this.logger.warn(`sweep failed: ${error.message}`));
    }, 30_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}

@Module({
  imports: [CatalogModule],
  controllers: [BiddingController, MerchantBiddingController],
  providers: [BiddingService, ExpirySweeper],
  exports: [BiddingService],
})
export class BiddingModule {}
