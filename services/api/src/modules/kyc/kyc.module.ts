import { Module } from "@nestjs/common";
import { AdminKycController } from "./admin-kyc.controller";
import { DocumentUploadInterceptor } from "./document-upload";
import { KycCryptoService } from "./kyc-crypto.service";
import { KycService } from "./kyc.service";
import { MerchantOnboardingController } from "./merchant-onboarding.controller";
import { RiderOnboardingController } from "./rider-onboarding.controller";

@Module({
  controllers: [AdminKycController, MerchantOnboardingController, RiderOnboardingController],
  providers: [KycService, KycCryptoService, DocumentUploadInterceptor],
  exports: [KycService, KycCryptoService],
})
export class KycModule {}
