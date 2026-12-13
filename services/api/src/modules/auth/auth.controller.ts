import { Body, Controller, Get, Post } from "@nestjs/common";
import { IsIn, IsOptional, IsString, Length, Matches } from "class-validator";
import { AuthService } from "./auth.service";
import { CurrentUser, Public, type AuthUser } from "../../common/auth";

class RequestOtpDto {
  @IsString()
  @Matches(/^(\+?91)?[6-9]\d{9}$/, { message: "phone must be an Indian mobile number" })
  phone!: string;

  // ADMIN is accepted here only so the seeded demo operator can log in when
  // OTP_DEV_MODE is on; AuthService rejects ADMIN requests otherwise.
  @IsIn(["CUSTOMER", "MERCHANT", "RIDER", "ADMIN"])
  role!: "CUSTOMER" | "MERCHANT" | "RIDER" | "ADMIN";
}

class VerifyOtpDto {
  @IsString()
  requestId!: string;

  @IsString()
  @Length(4, 8)
  code!: string;

  @IsOptional()
  @IsString()
  @Length(3, 20)
  referralCode?: string;
}

class RefreshDto {
  @IsString()
  refreshToken!: string;
}

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("otp/request")
  requestOtp(@Body() body: RequestOtpDto) {
    return this.auth.requestOtp(body.phone, body.role);
  }

  @Public()
  @Post("otp/verify")
  verify(@Body() body: VerifyOtpDto) {
    return this.auth.verifyOtp(body.requestId, body.code, body.referralCode);
  }

  @Public()
  @Post("refresh")
  refresh(@Body() body: RefreshDto) {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post("logout")
  logout(@Body() body: RefreshDto) {
    return this.auth.logout(body.refreshToken);
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
