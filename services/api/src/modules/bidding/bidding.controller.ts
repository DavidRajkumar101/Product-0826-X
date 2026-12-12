import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { AppError } from "../../common/errors";
import { Idempotency } from "../../common/idempotency.service";
import { CatalogService } from "../catalog/catalog.service";
import { BiddingService } from "./bidding.service";

class BidItemDto {
  @IsUUID() productId!: string;
  @IsInt() @Min(1) @Max(100) quantity!: number;
  @IsOptional() @IsInt() @Min(1) targetUnitPricePaise?: number;
}

class CreateBidDto {
  @IsIn(["BID", "QUOTE"]) mode!: "BID" | "QUOTE";
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => BidItemDto)
  items!: BidItemDto[];
  @IsOptional() @IsUUID() addressId?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @IsString() @Length(0, 500) notes?: string;
  @IsOptional() @IsInt() @Min(100) @Max(10_000) radiusM?: number;
}

class SelectOfferDto {
  @IsUUID() offerId!: string;
}

class OfferLineDto {
  @IsUUID() requestItemId!: string;
  @IsInt() @Min(1) unitPricePaise!: number;
  @IsOptional() @IsInt() @Min(1) quantity?: number;
}

class SubmitOfferDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => OfferLineDto)
  lines!: OfferLineDto[];
  @IsInt() @Min(1) @Max(240) etaMinutes!: number;
  @IsOptional() @IsString() @Length(0, 300) note?: string;
}

@Controller("bids")
@Roles("CUSTOMER")
export class BiddingController {
  constructor(
    private readonly bidding: BiddingService,
    private readonly idempotency: Idempotency,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateBidDto,
    @Headers("idempotency-key") key?: string,
  ) {
    const result = await this.idempotency.run(key, user.id, "POST /bids", body, async () => ({
      status: 201,
      body: await this.bidding.createRequest(user.id, body),
    }));
    return result.body;
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.bidding.listRequests(user.id);
  }

  @Get(":id")
  detail(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.bidding.requestDetail(id, user.id);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.bidding.cancelRequest(id, user.id);
  }

  @Get(":id/offers")
  offers(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.bidding.listOffers(id, user.id);
  }

  @Post(":id/select")
  @HttpCode(200)
  async select(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: SelectOfferDto,
  ) {
    const offers = await this.bidding.listOffers(id, user.id);
    if (!offers.items.some((offer) => offer.id === body.offerId)) {
      throw AppError.badRequest("offer_not_in_request", "That offer does not belong to this request");
    }
    return this.bidding.selectOffer(body.offerId, user.id);
  }
}

@Controller("merchant/bids")
@Roles("MERCHANT")
export class MerchantBiddingController {
  constructor(
    private readonly bidding: BiddingService,
    private readonly catalog: CatalogService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query("shopId") shopId?: string) {
    const shop = await this.catalog.requireApprovedShop(user.id, shopId || undefined);
    return this.bidding.merchantRequests(shop.id);
  }

  @Post(":id/offers")
  async submit(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: SubmitOfferDto,
    @Query("shopId") shopId?: string,
  ) {
    const shop = await this.catalog.requireApprovedShop(user.id, shopId || undefined);
    return this.bidding.submitOffer(shop, id, body);
  }

  @Post(":id/reject")
  @HttpCode(200)
  async reject(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query("shopId") shopId?: string,
  ) {
    const shop = await this.catalog.requireApprovedShop(user.id, shopId || undefined);
    return this.bidding.rejectRequest(shop, id);
  }
}
