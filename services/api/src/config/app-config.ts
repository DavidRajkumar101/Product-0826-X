import { Injectable } from "@nestjs/common";

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`invalid number for ${name}: ${raw}`);
  return value;
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw === "1" || raw.toLowerCase() === "true";
}

@Injectable()
export class AppConfig {
  readonly nodeEnv = process.env.NODE_ENV ?? "development";
  readonly port = num("PORT", 3000);
  readonly databaseUrl =
    process.env.DATABASE_URL ?? "postgresql://nego:nego@localhost:5433/nego";
  readonly redisUrl = process.env.REDIS_URL ?? "";
  readonly jwtSecret = process.env.JWT_SECRET ?? "dev-only-change-me";
  readonly accessTtlSeconds = num("JWT_ACCESS_TTL_MINUTES", 15) * 60;
  readonly refreshTtlDays = num("JWT_REFRESH_TTL_DAYS", 30);
  // Wave 5 go-live: dev OTP codes are a dev convenience — off by default in
  // production, enabled explicitly via OTP_DEV_MODE (the local wrapper sets it).
  readonly otpDevMode = bool("OTP_DEV_MODE", this.nodeEnv !== "production");
  readonly otpDevCode = process.env.OTP_DEV_CODE ?? "123456";
  readonly otpTtlSeconds = num("OTP_TTL_SECONDS", 300);
  readonly otpMaxAttempts = num("OTP_MAX_ATTEMPTS", 5);
  readonly isTest = this.nodeEnv === "test";

  // KYC accepts explicitly fake documents only by default. Real documents have
  // an independent production gate and always require KYC_MASTER_KEY.
  readonly kycTestMode = bool("KYC_TEST_MODE", this.isTest);
  readonly kycAllowRealDocuments = bool("KYC_ALLOW_REAL_DOCUMENTS", false);
  readonly kycHttpsConfirmed = bool("KYC_HTTPS_CONFIRMED", false);
  readonly kycBackupsConfirmed = bool("KYC_BACKUPS_CONFIRMED", false);
  readonly kycKeyVersion = num("KYC_KEY_VERSION", 1);

  // Razorpay credentials are server-only. Only the public key id is returned
  // to an authenticated customer when initializing Checkout.
  readonly razorpayKeyId = process.env.RAZORPAY_KEY_ID ?? "";
  readonly razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET ?? "";
  readonly razorpayWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";
  readonly razorpayApiBase = (
    process.env.RAZORPAY_API_BASE?.trim() || "https://api.razorpay.com/v1"
  ).replace(/\/+$/, "");
  readonly razorpayEnabled =
    this.razorpayKeyId.trim().length > 0 && this.razorpayKeySecret.trim().length > 0;
  readonly paymentsDemoMode = bool("PAYMENTS_DEMO_MODE", this.isTest);

  // Open-source SMS Gateway for Android. Empty values keep dev OTP fallback.
  readonly smsGatewayUrl = process.env.SMS_GATEWAY_URL ?? "";
  readonly smsGatewayUsername = process.env.SMS_GATEWAY_USERNAME ?? "";
  readonly smsGatewayPassword = process.env.SMS_GATEWAY_PASSWORD ?? "";

  // Marketplace defaults; can be overridden at runtime by platform_config.
  readonly shopDiscoveryRadiusM = num("SHOP_DISCOVERY_RADIUS_M", 1000);
  readonly riderDiscoveryRadiusM = num("RIDER_DISCOVERY_RADIUS_M", 2000);
  readonly referralBonusPaise = num("REFERRAL_BONUS_PAISE", 5000);
  readonly maxTipPaise = num("MAX_TIP_PAISE", 100_000);

  // wave 4 — hardening
  readonly mediaDriver = process.env.MEDIA_DRIVER ?? "db"; // 'db' | 'r2'
  readonly r2AccountId = process.env.R2_ACCOUNT_ID ?? "";
  readonly r2AccessKeyId = process.env.R2_ACCESS_KEY_ID ?? "";
  readonly r2SecretAccessKey = process.env.R2_SECRET_ACCESS_KEY ?? "";
  readonly r2Bucket = process.env.R2_BUCKET ?? "";
  readonly r2PublicBaseUrl = process.env.R2_PUBLIC_BASE_URL ?? ""; // e.g. https://media.nego-market.example
  readonly expoAccessToken = process.env.EXPO_ACCESS_TOKEN ?? "";
  readonly rateLimitEnabled = bool("RATE_LIMIT_ENABLED", true);
  readonly rateLimitMaxRequests = num("RATE_LIMIT_MAX_REQUESTS", 120);
  readonly rateLimitWindowSeconds = num("RATE_LIMIT_WINDOW_SECONDS", 60);
  // 'db' (default) shares the limit across API replicas; 'memory' is per-process.
  readonly rateLimitStore = process.env.RATE_LIMIT_STORE === "memory" ? "memory" : "db";
  readonly apiPublicBaseUrl = process.env.API_PUBLIC_BASE_URL ?? "";

  // Comma-separated CORS origin allowlist. Unset = allow any origin (dev/legacy
  // behavior, logged as a warning in production); set it to lock the API down.
  readonly corsOriginsEnv = process.env.CORS_ORIGINS ?? "";
  readonly corsOrigins: string[] | null = this.corsOriginsEnv.trim()
    ? this.corsOriginsEnv.split(",").map((entry) => entry.trim()).filter(Boolean)
    : null;

  // Optional webhook that receives a JSON alert whenever a request 5xx's.
  readonly alertWebhookUrl = process.env.ALERT_WEBHOOK_URL ?? "";

  /** Startup guard: refuse unsafe production configuration. */
  validate(): void {
    if (this.nodeEnv !== "production") return;
    const problems: string[] = [];
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "dev-only-change-me") {
      problems.push("JWT_SECRET must be set to a strong random value in production");
    }
    if (this.otpDevMode) problems.push("OTP_DEV_MODE must be off in production (dev OTP codes leak)");
    if (this.paymentsDemoMode) problems.push("PAYMENTS_DEMO_MODE must be off in production");
    if (!this.corsOrigins) {
      problems.push("CORS_ORIGINS is unset — API allows any origin; set an explicit allowlist");
    }
    if (problems.length > 0) {
      throw new Error(`unsafe production configuration:\n - ${problems.join("\n - ")}`);
    }
  }
  readonly biddingWindowSeconds = num("BIDDING_WINDOW_SECONDS", 120);
  readonly offerValiditySeconds = num("OFFER_VALIDITY_SECONDS", 120);
  readonly platformFeePaise = num("PLATFORM_FEE_PAISE", 300);
  readonly commissionBps = num("COMMISSION_BPS", 600);
  readonly taxBps = num("TAX_BPS", 500);
  readonly maxOpenRequests = num("MAX_OPEN_REQUESTS", 3);
  readonly maxQuantityPerItem = num("MAX_QUANTITY_PER_ITEM", 20);
  readonly requestCooldownSeconds = num("REQUEST_COOLDOWN_SECONDS", 10);
  readonly riderPayoutBasePaise = num("RIDER_PAYOUT_BASE_PAISE", 2000);
  readonly riderPayoutPerKmPaise = num("RIDER_PAYOUT_PER_KM_PAISE", 500);

  // Open-source routing engine. The public demo server is fine for development;
  // production should use a managed or self-hosted OSRM instance.
  readonly osrmBaseUrl = process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org";
}
