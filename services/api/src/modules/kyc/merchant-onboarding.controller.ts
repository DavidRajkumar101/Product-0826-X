import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { IsString, Length } from "class-validator";
import type { Response } from "express";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { AppConfig } from "../../config/app-config";
import { DocumentUploadInterceptor, validateDocument, type UploadedKycFile } from "./document-upload";
import { KycService } from "./kyc.service";

class OwnerDto {
  @IsString() @Length(1, 80) ownerName!: string;
}

@Controller("merchant")
@Roles("MERCHANT")
export class MerchantOnboardingController {
  constructor(
    private readonly kyc: KycService,
    private readonly config: AppConfig,
  ) {}

  @Get("onboarding")
  onboarding(@CurrentUser() user: AuthUser) {
    return this.kyc.merchantOnboarding(user.id);
  }

  @Patch("owner")
  updateOwner(@CurrentUser() user: AuthUser, @Body() body: OwnerDto) {
    return this.kyc.updateOwner(user.id, body.ownerName);
  }

  @Put("onboarding/aadhaar")
  @UseInterceptors(DocumentUploadInterceptor)
  uploadAadhaar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: UploadedKycFile | undefined,
    @Body("testDocument") testDocument?: string,
  ) {
    const validated = validateDocument(
      file,
      "KYC",
      testDocument,
      this.config.kycTestMode && !this.config.kycAllowRealDocuments,
    );
    return this.kyc.uploadOwnerAadhaar(user.id, validated);
  }

  @Put("shops/:shopId/photo")
  @UseInterceptors(DocumentUploadInterceptor)
  uploadShopPhoto(
    @CurrentUser() user: AuthUser,
    @Param("shopId", new ParseUUIDPipe()) shopId: string,
    @UploadedFile() file: UploadedKycFile | undefined,
    @Body("testDocument") testDocument?: string,
  ) {
    const validated = validateDocument(
      file,
      "SHOP_PHOTO",
      testDocument,
      this.config.kycTestMode && !this.config.kycAllowRealDocuments,
    );
    return this.kyc.uploadShopPhoto(user.id, shopId, validated);
  }

  @Post("shops/:shopId/submit")
  @HttpCode(200)
  submitShop(@CurrentUser() user: AuthUser, @Param("shopId", new ParseUUIDPipe()) shopId: string) {
    return this.kyc.submitShop(user.id, shopId);
  }

  @Get("shops/:shopId/photo")
  async shopPhoto(
    @CurrentUser() user: AuthUser,
    @Param("shopId", new ParseUUIDPipe()) shopId: string,
    @Res() response: Response,
  ) {
    const photo = await this.kyc.shopPhoto(shopId, "OWNER", user.id);
    response.status(200);
    response.setHeader("Content-Type", photo.mime);
    response.setHeader("Content-Length", photo.bytes.length);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(photo.bytes);
  }
}
