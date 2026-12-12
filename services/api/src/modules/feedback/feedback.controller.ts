import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from "@nestjs/common";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { UpsertFeedbackDto } from "./feedback.dto";
import { FeedbackService } from "./feedback.service";

@Controller("orders")
@Roles("CUSTOMER", "MERCHANT", "RIDER")
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get(":orderId/feedback")
  orderFeedback(
    @CurrentUser() actor: AuthUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
  ) {
    return this.feedback.orderFeedback(orderId, actor);
  }

  @Put(":orderId/feedback")
  upsert(
    @CurrentUser() actor: AuthUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @Body() body: UpsertFeedbackDto,
  ) {
    return this.feedback.upsert(orderId, actor, body);
  }
}
