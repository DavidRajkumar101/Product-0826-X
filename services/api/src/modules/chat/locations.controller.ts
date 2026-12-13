import { Body, Controller, Post } from "@nestjs/common";
import { IsString, Length } from "class-validator";
import { Roles } from "../../common/auth";
import { LocationService } from "./location.service";

class ResolveMapLinkDto {
  @IsString() @Length(8, 2048) url!: string;
}

@Controller("locations")
@Roles("CUSTOMER", "RIDER")
export class LocationsController {
  constructor(private readonly locations: LocationService) {}

  @Post("resolve")
  resolve(@Body() body: ResolveMapLinkDto) {
    return this.locations.resolveMapUrl(body.url);
  }
}
