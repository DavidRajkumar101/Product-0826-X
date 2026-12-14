import { Body, Controller, Get, Patch } from "@nestjs/common";
import { IsBoolean, IsOptional } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { NotificationsService } from "./notifications.service";

class UpdatePreferencesDto {
  @IsOptional() @IsBoolean() orderPush?: boolean;
  @IsOptional() @IsBoolean() promoPush?: boolean;
  @IsOptional() @IsBoolean() bidPush?: boolean;
  @IsOptional() @IsBoolean() trackingPush?: boolean;
  @IsOptional() @IsBoolean() payoutPush?: boolean;
  @IsOptional() @IsBoolean() inApp?: boolean;
  @IsOptional() @IsBoolean() quietHours?: boolean;
  @IsOptional() @IsBoolean() sound?: boolean;
  @IsOptional() @IsBoolean() haptic?: boolean;
}

@Controller("notifications")
@Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get("preferences")
  getPreferences(@CurrentUser() user: AuthUser) {
    return this.notifications.get(user.id);
  }

  @Patch("preferences")
  updatePreferences(@CurrentUser() user: AuthUser, @Body() body: UpdatePreferencesDto) {
    return this.notifications.update(user.id, body as unknown as Record<string, unknown>);
  }
}
