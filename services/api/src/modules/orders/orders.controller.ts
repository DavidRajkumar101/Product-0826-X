import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
  ValidateNested,
} from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { AppError } from "../../common/errors";
import { Idempotency } from "../../common/idempotency.service";
import { CatalogService } from "../catalog/catalog.service";
import { OrdersService } from "./orders.service";

class CheckoutItemDto {
  @IsUUID() shopProductId!: string;
  @IsInt() @Min(1) quantity!: number;
}

class CheckoutRecipientDto {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(10, 20) phone!: string;
}

class CheckoutDto {
  @IsOptional() @IsUUID() offerId?: string;
  @IsOptional() @IsUUID() shopId?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => CheckoutItemDto)
  items?: CheckoutItemDto[];
  @IsOptional() @IsUUID() addressId?: string;
  @IsOptional() @ValidateNested() @Type(() => CheckoutRecipientDto) recipient?: CheckoutRecipientDto;
  @IsOptional() @IsIn(["COD", "UPI", "CARD"]) paymentMethod?: "COD" | "UPI" | "CARD";
  @IsOptional() @IsString() @Length(3, 20) couponCode?: string;
  @IsOptional() @IsInt() @Min(0) tipPaise?: number;
  @IsOptional() @IsInt() @Min(0) walletPaise?: number;
  @IsOptional() @IsString() scheduledFor?: string;
  @IsOptional() @IsUUID() slotId?: string;
}

class CancelOrderDto {
  @IsString() @Length(3, 300) reason!: string;
}

class OrderStatusDto {
  @IsIn(["SHOP_ACCEPTED", "PREPARING", "READY_FOR_PICKUP", "CANCELLED"])
  status!: string;
  @IsOptional() @IsString() @Length(0, 300) reason?: string;
}

@Controller("orders")
@Roles("CUSTOMER")
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly idempotency: Idempotency,
  ) {}

  @Post("checkout")
  async checkout(
    @CurrentUser() user: AuthUser,
    @Body() body: CheckoutDto,
    @Headers("idempotency-key") key?: string,
  ) {
    const result = await this.idempotency.run(key, user.id, "POST /orders/checkout", body, async () => ({
      status: 201,
      body: await this.orders.checkout(user.id, body),
    }));
    return result.body;
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.orders.listCustomerOrders(user.id);
  }

  @Get(":id")
  detail(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.orderDetail(id, user);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Get(":id/tracking")
  tracking(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.tracking(id, user);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Get(":id/pod")
  async pod(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() response: Response,
  ) {
    const photo = await this.orders.podForOrder(id, user);
    if (!photo) throw AppError.notFound("pod_not_found", "No proof-of-delivery photo for this order");
    if ("redirect" in photo) {
      response.status(302);
      response.setHeader("Location", photo.redirect);
      response.setHeader("Cache-Control", "private, max-age=3600");
      response.end();
      return;
    }
    response.status(200);
    response.setHeader("Content-Type", photo.mime);
    response.setHeader("Content-Length", photo.bytes.length);
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(photo.bytes);
  }

  @Get(":id/route")
  route(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.routeInfo(id, user);
  }

  @Post(":id/pay")
  @HttpCode(200)
  pay(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.markPaid(id, user.id);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: CancelOrderDto,
  ) {
    return this.orders.cancelOrder(id, user, body.reason);
  }

  /** One-tap reorder: clones the items + address of a past order into a new checkout. */
  @Post(":id/reorder")
  async reorder(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.reorder(user.id, id);
  }
}

/**
 * One-time codes are revealed by different parties: the shop reveals the
 * pickup code, the customer reveals the delivery code. Ownership is enforced
 * per code kind inside the service, so every signed-in role may call it.
 */
@Controller("order-codes")
@Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
export class OrderCodesController {
  constructor(private readonly orders: OrdersService) {}

  @Post(":id/:kind/reveal")
  @HttpCode(200)
  reveal(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("kind") kind: string,
  ) {
    if (kind !== "pickup" && kind !== "delivery") {
      throw AppError.badRequest("invalid_code_kind", "kind must be pickup or delivery");
    }
    return this.orders.revealCode(id, user, kind);
  }
}

@Controller("merchant/orders")
@Roles("MERCHANT")
export class MerchantOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly catalog: CatalogService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query("status") status?: string, @Query("shopId") shopId?: string) {
    const shop = await this.catalog.assertOwnedShop(user.id, shopId || undefined);
    return this.orders.listMerchantOrders(shop.id, status || undefined);
  }

  @Get(":id")
  detail(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.orders.orderDetail(id, user);
  }

  @Patch(":id/status")
  @HttpCode(200)
  async advance(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: OrderStatusDto,
  ) {
    return this.orders.updateStatus(id, user, body.status, body.reason);
  }
}

@Controller("riders")
@Roles("RIDER")
export class RiderOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get("orders")
  list(@CurrentUser() user: AuthUser) {
    return this.orders.listRiderOrders(user.id);
  }
}
