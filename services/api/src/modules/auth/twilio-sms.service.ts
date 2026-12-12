import { Injectable, Logger } from "@nestjs/common";
import { AppError } from "../../common/errors";

/** Twilio Programmable SMS using an API key pair (never the account auth token). */
@Injectable()
export class TwilioSmsService {
  private readonly logger = new Logger(TwilioSmsService.name);
  private readonly accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() ?? "";
  private readonly apiKeySid = process.env.TWILIO_API_KEY_SID?.trim() ?? "";
  private readonly apiKeySecret = process.env.TWILIO_API_KEY_SECRET?.trim() ?? "";
  private readonly fromNumber = process.env.TWILIO_FROM_NUMBER?.trim() ?? "";
  private readonly messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() ?? "";

  constructor() {
    if (this.credentialsPresent && !this.configured) {
      this.logger.warn("Twilio credentials found, but TWILIO_FROM_NUMBER or TWILIO_MESSAGING_SERVICE_SID is required; SMS stays in fallback mode");
    }
  }

  get credentialsPresent(): boolean {
    return Boolean(this.accountSid && this.apiKeySid && this.apiKeySecret);
  }

  get configured(): boolean {
    return this.credentialsPresent && Boolean(this.fromNumber || this.messagingServiceSid);
  }

  async sendOtp(phone: string, code: string): Promise<void> {
    if (!this.configured) throw new AppError("sms_not_configured", "Twilio SMS is not fully configured", 503);
    const credentials = Buffer.from(`${this.apiKeySid}:${this.apiKeySecret}`).toString("base64");
    const form = new URLSearchParams({
      To: phone,
      Body: `Your nego verification code is ${code}. It expires in 5 minutes. Do not share it with anyone.`,
    });
    if (this.messagingServiceSid) form.set("MessagingServiceSid", this.messagingServiceSid);
    else form.set("From", this.fromNumber);

    let response: Response;
    try {
      response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.accountSid)}/Messages.json`,
        {
          method: "POST",
          headers: {
            authorization: `Basic ${credentials}`,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: form,
          signal: AbortSignal.timeout(15_000),
        },
      );
    } catch (error) {
      this.logger.error(`Twilio request failed: ${(error as Error).message}`);
      throw new AppError("sms_dispatch_failed", "Could not reach the SMS provider", 502);
    }

    if (!response.ok) {
      const body = await response.text();
      this.logger.error(`Twilio rejected the message with ${response.status}: ${body.slice(0, 200)}`);
      throw new AppError("sms_dispatch_failed", "The SMS provider rejected the message", 502);
    }
    this.logger.log(`OTP sent via Twilio to ${phone.slice(0, 3)}****${phone.slice(-2)}`);
  }
}
