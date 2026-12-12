import { Injectable, Logger } from "@nestjs/common";
import { AppConfig } from "../../config/app-config";
import { AppError } from "../../common/errors";
import { TwilioSmsService } from "./twilio-sms.service";

/**
 * Sends OTPs through the open-source SMS Gateway for Android.
 *
 * Local mode:  SMS_GATEWAY_URL=http://<phone-ip>:8080/message
 * Cloud mode:  SMS_GATEWAY_URL=https://api.sms-gate.app/3rdparty/v1/message
 * Both modes use basic auth and the same textMessage/phoneNumbers payload.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(
    private readonly config: AppConfig,
    private readonly twilio: TwilioSmsService,
  ) {}

  get configured(): boolean {
    return this.twilio.configured || this.config.smsGatewayUrl.trim().length > 0;
  }

  async sendOtp(phone: string, code: string): Promise<void> {
    if (this.twilio.configured) return this.twilio.sendOtp(phone, code);
    if (!this.configured) {
      this.logger.warn(
        `SMS gateway not configured; OTP not sent to ${phone.slice(0, 3)}****${phone.slice(-2)}`,
      );
      return;
    }

    const credentials = Buffer.from(
      `${this.config.smsGatewayUsername}:${this.config.smsGatewayPassword}`,
    ).toString("base64");

    let response: Response;
    try {
      response = await fetch(this.config.smsGatewayUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Basic ${credentials}`,
        },
        body: JSON.stringify({
          textMessage: {
            text: `Your nego verification code is ${code}. It expires in 5 minutes.`,
          },
          phoneNumbers: [phone],
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      this.logger.error(`SMS gateway request failed: ${(error as Error).message}`);
      throw new AppError("sms_dispatch_failed", "Could not reach the SMS gateway", 502);
    }

    if (!response.ok) {
      const body = await response.text();
      this.logger.error(`SMS gateway returned ${response.status}: ${body.slice(0, 200)}`);
      throw new AppError("sms_dispatch_failed", "The SMS gateway rejected the message", 502);
    }

    this.logger.log(`OTP sent via SMS Gateway for Android to ${phone.slice(0, 3)}****${phone.slice(-2)}`);
  }
}
