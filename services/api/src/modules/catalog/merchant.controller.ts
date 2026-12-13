import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { CatalogService } from "./catalog.service";

class CreateShopDto {
  @IsString() @Length(2, 80) name!: string;
  @IsOptional() @IsString() @Length(0, 500) description?: string;
  @IsOptional() @IsString() phone?: string;
  @IsString() @Length(3, 200) addressLine!: string;
  @IsOptional() @IsString() area?: string;
  @IsOptional() @IsString() pincode?: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @IsInt() @Min(0) @Max(20_000) deliveryFeePaise?: number;
  @IsOptional() @IsInt() @Min(0) minOrderPaise?: number;
  @IsOptional() @IsInt() @Min(0) @Max(240) prepTimeMinutes?: number;
}

class UpdateShopDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() @Length(10, 20) phone?: string;
  @IsOptional() @IsString() @Length(3, 200) addressLine?: string;
  @IsOptional() @IsString() @Length(0, 100) area?: string;
  @IsOptional() @IsString() @Length(6, 6) pincode?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @IsBoolean() isOpen?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(20_000) deliveryFeePaise?: number;
  @IsOptional() @IsInt() @Min(0) minOrderPaise?: number;
  @IsOptional() @IsInt() @Min(0) @Max(240) prepTimeMinutes?: number;
  @IsOptional() @IsString() opensAt?: string;
  @IsOptional() @IsString() closesAt?: string;
}

class UpsertListingDto {
  @IsUUID() productId!: string;
  @IsInt() @Min(1) pricePaise!: number;
  @IsOptional() @IsInt() @Min(1) mrpPaise?: number;
  @IsOptional() @IsInt() @Min(1) minPricePaise?: number;
  @IsInt() @Min(0) stockQty!: number;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
}

class UpdateListingDto {
  @IsOptional() @IsInt() @Min(1) pricePaise?: number;
  @IsOptional() @IsInt() @Min(1) minPricePaise?: number;
  @IsOptional() @IsInt() @Min(0) stockQty?: number;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
}

class ProposeProductDto {
  @IsString() @Length(2, 120) name!: string;
  @IsOptional() @IsString() brand?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsString() packSize?: string;
  @IsOptional() @IsUUID() categoryId?: string;
}

class CreateSlotDto {
  @IsInt() @Min(0) @Max(1439) startMinute!: number;
  @IsInt() @Min(1) @Max(1440) endMinute!: number;
  @IsInt() @Min(1) @Max(100) capacity!: number;
}

class SlotStatusDto {
  @IsBoolean() active!: boolean;
}

@Controller("merchant")
@Roles("MERCHANT")
export class MerchantController {
  constructor(private readonly catalog: CatalogService) {}

  @Post("shop")
  async createShop(@CurrentUser() user: AuthUser, @Body() body: CreateShopDto) {
    const shop = await this.catalog.createShop(user.id, {
      ...body,
      description: body.description,
      area: body.area,
      pincode: body.pincode,
      phone: body.phone,
    });
    return this.catalog.presentShop(shop);
  }

  @Get("shops")
  async myShops(@CurrentUser() user: AuthUser) {
    return this.catalog.myShops(user.id);
  }

  @Patch("shops/:shopId")
  async updateShop(
    @CurrentUser() user: AuthUser,
    @Param("shopId", new ParseUUIDPipe()) shopId: string,
    @Body() body: UpdateShopDto,
  ) {
    return this.catalog.updateShop(user.id, shopId, body);
  }

  @Get("shop/products")
  async listings(
    @CurrentUser() user: AuthUser,
    @Query("shopId") shopId?: string,
    @Query("categoryId") categoryId?: string,
  ) {
    const shop = await this.catalog.assertOwnedShop(user.id, shopId || undefined);
    return this.catalog.listings(shop.id, categoryId || undefined);
  }

  @Post("shop/products")
  async upsertListing(@CurrentUser() user: AuthUser, @Body() body: UpsertListingDto) {
    const shop = await this.catalog.assertOwnedShop(user.id);
    return this.catalog.upsertListing(shop, body);
  }

  @Patch("shop-products/:id")
  async updateListing(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateListingDto,
  ) {
    const shop = await this.catalog.assertOwnedShop(user.id);
    return this.catalog.updateListing(shop, id, body);
  }

  @Post("products")
  async proposeProduct(@CurrentUser() user: AuthUser, @Body() body: ProposeProductDto) {
    return this.catalog.proposeProduct(user.id, body);
  }

  @Get("slots")
  mySlots(@CurrentUser() user: AuthUser) {
    return this.catalog.mySlots(user.id);
  }

  @Post("slots")
  createSlot(@CurrentUser() user: AuthUser, @Body() body: CreateSlotDto) {
    return this.catalog.createSlot(user.id, body);
  }

  @Patch("slots/:slotId")
  setSlotActive(
    @CurrentUser() user: AuthUser,
    @Param("slotId", new ParseUUIDPipe()) slotId: string,
    @Body() body: SlotStatusDto,
  ) {
    return this.catalog.setSlotActive(user.id, slotId, body.active);
  }

  @Get("analytics")
  analytics(@CurrentUser() user: AuthUser) {
    return this.catalog.merchantAnalytics(user.id);
  }
}
