import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { AuthUser, CurrentUser, Roles } from "../../common/auth";
import { SupportService } from "./support.service";

class CreateTicketDto {
  @IsString()
  @MaxLength(200)
  subject!: string;

  @IsString()
  @MaxLength(4000)
  message!: string;
}

class MessageDto {
  @IsString()
  @MaxLength(4000)
  body!: string;
}

const TICKET_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;

class StatusDto {
  @IsIn([...TICKET_STATUSES])
  status!: string;
}

@Controller("support")
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Post("tickets")
  create(@CurrentUser() user: AuthUser, @Body() body: CreateTicketDto) {
    return this.support.createTicket(user, body);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Get("tickets")
  myTickets(@CurrentUser() user: AuthUser) {
    return this.support.myTickets(user);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Get("tickets/:id")
  ticket(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.support.ticketWithMessages(id, user);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Post("tickets/:id/messages")
  postMessage(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: MessageDto) {
    return this.support.postMessage(id, user, body.body);
  }

  @Roles("CUSTOMER", "MERCHANT", "RIDER", "ADMIN")
  @Patch("tickets/:id/status")
  setStatus(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: StatusDto) {
    return this.support.setStatus(id, user, body.status);
  }

  @Roles("ADMIN")
  @Get("inbox")
  inbox(@CurrentUser() user: AuthUser, @Query("status") status?: string) {
    return this.support.inbox(user, status);
  }
}
