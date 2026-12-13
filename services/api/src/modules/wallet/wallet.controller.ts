import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { AuthUser, CurrentUser, Roles } from "../../common/auth";
import { CouponsService, WalletService } from "./wallet.service";

class TopupDto {
  @IsInt()
  @Min(100)
  @Max(1_000_000)
  amountPaise!: number;
}

class CreateCouponDto {
  @IsString()
  @MaxLength(20)
  code!: string;

  @IsIn(["PERCENT", "FLAT"])
  kind!: "PERCENT" | "FLAT";

  @IsInt()
  @Min(1)
  value!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minOrderPaise?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxDiscountPaise?: number;

  @IsOptional()
  @IsString()
  expiresAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  usageLimit?: number;
}

class PatchCouponDto {
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  expiresAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  usageLimit?: number;
}

@Controller("wallet")
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Get()
  balance(@CurrentUser() user: AuthUser) {
    return this.wallet.balance(user.id);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Post("topup")
  topup(@CurrentUser() user: AuthUser, @Body() body: TopupDto) {
    return this.wallet.topup(user.id, body.amountPaise);
  }
}

@Controller("admin/coupons")
@Roles("ADMIN")
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  list() {
    return this.coupons.list();
  }

  @Post()
  create(@Body() body: CreateCouponDto) {
    return this.coupons.create(body);
  }

  @Patch(":code")
  update(@Param("code") code: string, @Body() body: PatchCouponDto) {
    return this.coupons.update(code, body);
  }
}
