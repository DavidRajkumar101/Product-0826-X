import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { IsBoolean, IsNumber, IsString, Length, Max, Min } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { PhotoUploadInterceptor, type UploadedPhotoFile } from "../customer/photo";
import { DeliveryService } from "./delivery.service";

class AvailabilityDto {
  @IsBoolean() isOnline!: boolean;
}

class LocationDto {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
}

class OtpDto {
  @IsString() @Length(4, 8) otp!: string;
}

@Controller("riders")
@Roles("RIDER")
export class RiderController {
  constructor(private readonly delivery: DeliveryService) {}

  @Patch("availability")
  availability(@CurrentUser() user: AuthUser, @Body() body: AvailabilityDto) {
    return this.delivery.setAvailability(user.id, body.isOnline);
  }

  @Post("location")
  @HttpCode(200)
  location(@CurrentUser() user: AuthUser, @Body() body: LocationDto) {
    return this.delivery.updateLocation(user.id, body.lat, body.lng);
  }

  @Get("earnings")
  earnings(@CurrentUser() user: AuthUser) {
    return this.delivery.earnings(user.id);
  }

  @Get("insights")
  insights(@CurrentUser() user: AuthUser) {
    return this.delivery.insights(user.id);
  }
}

@Controller("delivery/jobs")
@Roles("RIDER")
export class DeliveryJobsController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get()
  available(@CurrentUser() user: AuthUser) {
    return this.delivery.availableJobs(user.id);
  }

  @Get(":id")
  detail(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.delivery.jobDetail(id, user.id);
  }

  @Post(":id/accept")
  @HttpCode(200)
  accept(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.delivery.acceptJob(id, user.id);
  }

  @Post(":id/arrive")
  @HttpCode(200)
  arrive(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.delivery.arriveAtShop(id, user.id);
  }

  @Post(":id/pickup")
  @HttpCode(200)
  pickup(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: OtpDto,
  ) {
    return this.delivery.pickup(id, user.id, body.otp);
  }

  @Post(":id/start")
  @HttpCode(200)
  start(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.delivery.startDelivery(id, user.id);
  }

  @Post(":id/deliver")
  @HttpCode(200)
  deliver(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: OtpDto,
  ) {
    return this.delivery.deliver(id, user.id, body.otp);
  }

  @Post(":id/pod")
  @HttpCode(200)
  @UseInterceptors(PhotoUploadInterceptor)
  pod(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @UploadedFile() file?: UploadedPhotoFile,
  ) {
    return this.delivery.uploadPod(id, user.id, file);
  }
}
