import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AppConfig } from "../config/app-config";
import { Db } from "../db/db.service";
import { Idempotency } from "./idempotency.service";
import { MetricsService } from "./metrics.service";
import { RealtimeGateway } from "./realtime.gateway";
import { Settings } from "./settings.service";

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        secret: config.jwtSecret,
        signOptions: { issuer: "nego" },
        verifyOptions: { issuer: "nego" },
      }),
    }),
  ],
  providers: [AppConfig, Db, Settings, Idempotency, RealtimeGateway, MetricsService],
  exports: [AppConfig, Db, Settings, Idempotency, RealtimeGateway, MetricsService, JwtModule],
})
export class CoreModule {}
