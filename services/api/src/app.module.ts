import { Module, ValidationPipe } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { AllExceptionsFilter } from "./common/exception.filter";
import { JwtAuthGuard, RolesGuard } from "./common/auth";
import { CoreModule } from "./common/core.module";
import { RateLimitGuard } from "./common/rate-limit.guard";
import { AdminModule } from "./modules/admin/admin.module";
import { AuthModule } from "./modules/auth/auth.module";
import { BiddingModule } from "./modules/bidding/bidding.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { ChatModule } from "./modules/chat/chat.module";
import { CustomerModule } from "./modules/customer/customer.module";
import { DeliveryModule } from "./modules/delivery/delivery.module";
import { DiscoveryModule } from "./modules/discovery/discovery.module";
import { FavoritesModule } from "./modules/favorites/favorites.module";
import { MediaModule } from "./modules/media/media.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { PushModule } from "./modules/push/push.module";
import { FeedbackModule } from "./modules/feedback/feedback.module";
import { HealthModule } from "./modules/health/health.module";
import { IssuesModule } from "./modules/issues/issues.module";
import { KycModule } from "./modules/kyc/kyc.module";
import { LedgerModule } from "./modules/ledger/ledger.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { PaymentsModule } from "./modules/payments/payments.module";
import { SupportModule } from "./modules/support/support.module";
import { WalletModule } from "./modules/wallet/wallet.module";

@Module({
  imports: [
    CoreModule,
    LedgerModule,
    AuthModule,
    CustomerModule,
    CatalogModule,
    DiscoveryModule,
    BiddingModule,
    OrdersModule,
    PaymentsModule,
    DeliveryModule,
    ChatModule,
    KycModule,
    FeedbackModule,
    AdminModule,
    HealthModule,
    IssuesModule,
    SupportModule,
    WalletModule,
    FavoritesModule,
    MediaModule,
    NotificationsModule,
    PushModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({ whitelist: true, transform: true, stopAtFirstError: false }),
    },
  ],
})
export class AppModule {}
