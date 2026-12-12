import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { IsIn, IsOptional, IsString, Length } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { AppError } from "../../common/errors";
import { AppConfig } from "../../config/app-config";
import { DocumentUploadInterceptor, validateDocument, type UploadedKycFile } from "./document-upload";
import { KycService, type KycDocumentType } from "./kyc.service";

class RiderDetailsDto {
  @IsOptional() @IsString() @Length(1, 80) displayName?: string;
  @IsOptional() @IsIn(["BIKE", "SCOOTER", "BICYCLE", "OTHER"]) vehicleType?: string;
  @IsOptional() @IsString() @Length(1, 24) vehicleRegistration?: string;
  @IsOptional() @IsString() @Length(0, 300) localAddress?: string;
}

function documentType(value: string): KycDocumentType {
  const normalized = value.replace(/-/g, "_").toUpperCase();
  if (!["DRIVING_LICENCE", "RC_BOOK", "ADDRESS_PROOF", "AADHAAR"].includes(normalized)) {
    throw AppError.badRequest("invalid_document_type", "Unknown rider document type");
  }
  return normalized as KycDocumentType;
}

@Controller("rider")
@Roles("RIDER")
export class RiderOnboardingController {
  constructor(
    private readonly kyc: KycService,
    private readonly config: AppConfig,
  ) {}

  @Get("onboarding")
  onboarding(@CurrentUser() user: AuthUser) {
    return this.kyc.riderOnboarding(user.id);
  }

  @Patch("onboarding")
  update(@CurrentUser() user: AuthUser, @Body() body: RiderDetailsDto) {
    return this.kyc.updateRider(user.id, body);
  }

  @Put("onboarding/documents/:type")
  @UseInterceptors(DocumentUploadInterceptor)
  upload(
    @CurrentUser() user: AuthUser,
    @Param("type") type: string,
    @UploadedFile() file: UploadedKycFile | undefined,
    @Body("testDocument") testDocument?: string,
  ) {
    const kind = documentType(type);
    const validated = validateDocument(
      file,
      "KYC",
      testDocument,
      this.config.kycTestMode && !this.config.kycAllowRealDocuments,
    );
    return this.kyc.uploadRiderDocument(user.id, kind, validated);
  }

  @Post("onboarding/submit")
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser) {
    return this.kyc.submitRider(user.id);
  }
}
