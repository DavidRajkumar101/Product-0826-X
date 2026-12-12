import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import { IsString, Length } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { PaymentsService, type RazorpayVerificationInput } from "./payments.service";

class RazorpayVerifyDto implements RazorpayVerificationInput {
  @IsString() @Length(1, 255) razorpay_order_id!: string;
  @IsString() @Length(1, 255) razorpay_payment_id!: string;
  @IsString() @Length(64, 64) razorpay_signature!: string;
}

@Controller("payments")
@Roles("CUSTOMER")
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get("config")
  config() {
    return this.payments.customerConfig();
  }
}

@Controller("orders")
@Roles("CUSTOMER")
export class OrderPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(":id/payments/razorpay/order")
  @HttpCode(200)
  initialize(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.payments.initializeRazorpay(id, user.id);
  }

  @Post(":id/payments/razorpay/verify")
  @HttpCode(200)
  verify(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: RazorpayVerifyDto,
  ) {
    return this.payments.verifyRazorpay(id, user.id, body);
  }
}
