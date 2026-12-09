import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AppConfig } from "../config/app-config";
import { Db } from "../db/db.service";
import { Idempotency } from "./idempotency.service";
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
  providers: [AppConfig, Db, Settings, Idempotency, RealtimeGateway],
  exports: [AppConfig, Db, Settings, Idempotency, RealtimeGateway, JwtModule],
})
export class CoreModule {}
