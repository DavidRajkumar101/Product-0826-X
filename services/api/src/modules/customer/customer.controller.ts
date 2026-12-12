import {
  Body,
  Controller,
  Delete,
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
import { Type } from "class-transformer";
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from "class-validator";
import type { Response } from "express";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { CustomerService } from "./customer.service";
import { PhotoUploadInterceptor, validatePhoto, type UploadedPhotoFile } from "./photo";

class ProfileDto {
  @IsString() @Length(1, 80) displayName!: string;
}

export class AddressDto {
  @IsOptional() @IsString() @Length(1, 30) label?: string;
  @IsOptional() @IsString() @Length(3, 200) line1?: string;
  @ValidateIf((_input, value) => value !== undefined && value !== null)
  @IsString() @Length(0, 200) line2?: string | null;
  @ValidateIf((_input, value) => value !== undefined && value !== null)
  @IsString() @Length(0, 100) area?: string | null;
  @IsOptional() @IsString() @Length(1, 100) city?: string;
  @IsOptional() @IsString() @Matches(/^\d{6}$/) pincode?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @ValidateIf((_input, value) => value !== undefined && value !== null)
  @IsString() @Length(0, 300) deliveryInstructions?: string | null;
  @ValidateIf((_input, value) => value !== undefined && value !== null)
  @IsString() @Length(1, 80) recipientName?: string | null;
  @ValidateIf((_input, value) => value !== undefined && value !== null)
  @IsString() @Length(10, 16) recipientPhone?: string | null;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

@Controller("customer")
@Roles("CUSTOMER")
export class CustomerController {
  constructor(private readonly customer: CustomerService) {}

  @Get("profile")
  profile(@CurrentUser() user: AuthUser) {
    return this.customer.profile(user.id);
  }

  @Patch("profile")
  updateProfile(@CurrentUser() user: AuthUser, @Body() body: ProfileDto) {
    return this.customer.updateProfile(user.id, body.displayName);
  }

  @Get("profile/photo")
  async photo(@CurrentUser() user: AuthUser, @Res() response: Response): Promise<void> {
    const photo = await this.customer.photo(user.id);
    response.status(200);
    response.setHeader("Content-Type", photo.mime);
    response.setHeader("Content-Length", photo.bytes.length);
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(photo.bytes);
  }

  @Put("profile/photo")
  @UseInterceptors(PhotoUploadInterceptor)
  uploadPhoto(@CurrentUser() user: AuthUser, @UploadedFile() file?: UploadedPhotoFile) {
    const photo = validatePhoto(file);
    return this.customer.savePhoto(user.id, photo.bytes, photo.mime);
  }

  @Delete("profile/photo")
  deletePhoto(@CurrentUser() user: AuthUser) {
    return this.customer.deletePhoto(user.id);
  }

  @Get("addresses")
  addresses(@CurrentUser() user: AuthUser) {
    return this.customer.listAddresses(user.id);
  }

  @Post("addresses")
  createAddress(@CurrentUser() user: AuthUser, @Body() body: AddressDto) {
    return this.customer.createAddress(user.id, body);
  }

  @Patch("addresses/:id")
  updateAddress(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: AddressDto,
  ) {
    return this.customer.updateAddress(user.id, id, body);
  }

  @Delete("addresses/:id")
  @HttpCode(200)
  deleteAddress(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.customer.deleteAddress(user.id, id);
  }
}
