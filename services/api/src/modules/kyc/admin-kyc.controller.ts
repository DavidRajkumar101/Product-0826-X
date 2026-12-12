import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Res,
} from "@nestjs/common";
import { IsIn, IsOptional, IsString, Length } from "class-validator";
import type { Response } from "express";
import { Roles } from "../../common/auth";
import { AppError } from "../../common/errors";
import { CurrentUser, type AuthUser } from "../../common/auth";
import { KycService, type KycStatus } from "./kyc.service";

class ReviewDocumentDto {
  @IsIn(["APPROVED", "REJECTED"]) status!: "APPROVED" | "REJECTED";
  @IsOptional() @IsString() @Length(0, 500) note?: string;
}

class ReviewSubjectDto {
  @IsIn(["APPROVED", "REJECTED", "SUSPENDED"]) status!: "APPROVED" | "REJECTED" | "SUSPENDED";
  @IsOptional() @IsString() @Length(0, 500) note?: string;
}

function status(value?: string): KycStatus | undefined {
  if (!value) return undefined;
  if (!["DRAFT", "PENDING", "APPROVED", "REJECTED", "SUSPENDED"].includes(value)) {
    throw AppError.badRequest("invalid_kyc_status", "Unknown KYC status filter");
  }
  return value as KycStatus;
}

@Controller("admin/kyc")
@Roles("ADMIN")
export class AdminKycController {
  constructor(private readonly kyc: KycService) {}

  @Get("riders")
  riders(@Query("status") value?: string) {
    return this.kyc.listRiders(status(value));
  }

  @Get("riders/:id")
  rider(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.kyc.riderDetail(id);
  }

  @Patch("riders/:id")
  reviewRider(
    @CurrentUser() actor: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ReviewSubjectDto,
  ) {
    return this.kyc.reviewRider(actor.id, id, body.status, body.note);
  }

  @Get("shops")
  shops(@Query("status") value?: string) {
    return this.kyc.listShops(status(value));
  }

  @Get("shops/:id")
  shop(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.kyc.shopDetail(id);
  }

  @Get("shops/:id/photo")
  async shopPhoto(@Param("id", new ParseUUIDPipe()) id: string, @Res() response: Response) {
    const photo = await this.kyc.shopPhoto(id, "ADMIN");
    response.status(200);
    response.setHeader("Content-Type", photo.mime);
    response.setHeader("Content-Length", photo.bytes.length);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(photo.bytes);
  }

  @Patch("shops/:id")
  reviewShop(
    @CurrentUser() actor: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ReviewSubjectDto,
  ) {
    return this.kyc.reviewShop(actor.id, id, body.status, body.note);
  }

  @Get("documents/:id/content")
  async document(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() response: Response,
  ) {
    const document = await this.kyc.documentContent(id);
    response.status(200);
    response.setHeader("Content-Type", document.mime);
    response.setHeader("Content-Length", document.bytes.length);
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(document.bytes);
  }

  @Patch("documents/:id")
  reviewDocument(
    @CurrentUser() actor: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ReviewDocumentDto,
  ) {
    return this.kyc.reviewDocument(actor.id, id, body.status, body.note);
  }

  @Get("audit")
  audit(@Query("subjectType") subjectType: string, @Query("subjectId", new ParseUUIDPipe()) subjectId: string) {
    if (!["RIDER", "SHOP"].includes(subjectType)) {
      throw AppError.badRequest("invalid_audit_subject", "subjectType must be RIDER or SHOP");
    }
    return this.kyc.auditHistory(subjectType as "RIDER" | "SHOP", subjectId);
  }
}
