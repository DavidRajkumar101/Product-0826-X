import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";
import { ISSUE_STATUSES, ISSUE_TYPES } from "@nego/domain";
import { AuthUser, CurrentUser, Roles } from "../../common/auth";
import { IssuesService } from "./issues.service";

class OpenIssueDto {
  @IsIn([...ISSUE_TYPES])
  type!: string;

  @IsString()
  @MaxLength(2000)
  description!: string;
}

class ResolveIssueDto {
  @IsIn([...ISSUE_STATUSES])
  status!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  refundPaise?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

@Controller()
export class IssuesController {
  constructor(private readonly issues: IssuesService) {}

  @Roles("CUSTOMER", "RIDER")
  @Post("orders/:id/issue")
  open(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: OpenIssueDto) {
    return this.issues.open(id, user, body);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Get("orders/:id/issue")
  forOrder(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.issues.forOrder(id, user);
  }

  @Roles("MERCHANT", "ADMIN")
  @Patch("issues/:id")
  resolve(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ResolveIssueDto) {
    return this.issues.resolve(id, user, body);
  }

  @Roles("ADMIN")
  @Get("admin/issues")
  list(@CurrentUser() user: AuthUser, @Param() _params: unknown, @Query("status") status?: string) {
    return this.issues.listAdmin(user, status);
  }
}
