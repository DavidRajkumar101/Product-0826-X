import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { Type } from "class-transformer";
import { ArrayMinSize, IsArray, IsInt, IsUUID, Min, ValidateNested } from "class-validator";
import { Public } from "../../common/auth";
import { CatalogService } from "./catalog.service";
import { KycService } from "../kyc/kyc.service";

class BasketLineDto {
  @IsUUID()
  shopProductId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

class QuoteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BasketLineDto)
  items!: BasketLineDto[];
}

@Controller("shops")
export class ShopsController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly kyc: KycService,
  ) {}

  @Public()
  @Get(":id")
  shop(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.catalog.shop(id);
  }

  @Public()
  @Get(":id/products")
  async listings(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("categoryId") categoryId?: string,
  ) {
    await this.catalog.requirePublicShop(id);
    return this.catalog.listings(id, categoryId || undefined);
  }

  @Public()
  @Post(":id/quote")
  async quote(@Param("id", new ParseUUIDPipe()) id: string, @Body() body: QuoteDto) {
    await this.catalog.requirePublicShop(id);
    return this.catalog.quoteForBasket(id, body.items);
  }

  @Public()
  @Get(":id/slots")
  async slots(@Param("id", new ParseUUIDPipe()) id: string) {
    await this.catalog.requirePublicShop(id);
    return this.catalog.publicSlots(id);
  }

  @Public()
  @Get(":id/reviews")
  reviews(@Param("id", new ParseUUIDPipe()) id: string, @Query("limit") limit?: string) {
    const parsed = Number(limit);
    return this.catalog.shopReviews(id, Number.isFinite(parsed) ? Math.min(Math.max(Math.floor(parsed), 1), 50) : 20);
  }

  @Public()
  @Get(":id/photo")
  async photo(@Param("id", new ParseUUIDPipe()) id: string, @Res() response: Response) {
    const photo = await this.kyc.shopPhoto(id, "PUBLIC");
    response.status(200);
    response.setHeader("Content-Type", photo.mime);
    response.setHeader("Content-Length", photo.bytes.length);
    response.setHeader("Cache-Control", "public, max-age=300");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(photo.bytes);
  }
}
