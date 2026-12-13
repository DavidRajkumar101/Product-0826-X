import { Body, Controller, Delete, Get, Post } from "@nestjs/common";
import { IsIn, IsString, Length } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { PushService } from "./push.service";

class RegisterTokenDto {
  @IsString()
  @Length(10, 500)
  token!: string;

  @IsIn(["ANDROID", "IOS", "WEB"])
  platform!: "ANDROID" | "IOS" | "WEB";
}

@Controller("push")
@Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
export class PushController {
  constructor(private readonly push: PushService) {}

  @Post("tokens")
  register(@CurrentUser() user: AuthUser, @Body() body: RegisterTokenDto) {
    return this.push.register(user.id, body.token, body.platform);
  }

  @Delete("tokens")
  unregister(@CurrentUser() user: AuthUser, @Body() body: RegisterTokenDto) {
    return this.push.unregister(user.id, body.token);
  }

  @Get("tokens")
  tokens(@CurrentUser() user: AuthUser) {
    return this.push.tokensFor(user.id).then((tokens) => ({ count: tokens.length }));
  }
}
