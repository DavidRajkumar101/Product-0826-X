import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from "@nestjs/common";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { AdminFeedbackQueryDto, ModerateFeedbackDto } from "./feedback.dto";
import { FeedbackService } from "./feedback.service";

@Controller("admin/feedback")
@Roles("ADMIN")
export class AdminFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  list(@CurrentUser() actor: AuthUser, @Query() filters: AdminFeedbackQueryDto) {
    return this.feedback.listAdmin(actor, filters);
  }

  @Patch(":id")
  moderate(
    @CurrentUser() actor: AuthUser,
    @Param("id", new ParseUUIDPipe()) feedbackId: string,
    @Body() body: ModerateFeedbackDto,
  ) {
    return this.feedback.moderate(feedbackId, actor, body);
  }
}
