import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { SmsService } from "./sms.service";
import { TwilioSmsService } from "./twilio-sms.service";

@Module({
  controllers: [AuthController],
  providers: [AuthService, SmsService, TwilioSmsService],
  exports: [AuthService, SmsService],
})
export class AuthModule {}
