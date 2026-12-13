import { createHash } from "node:crypto";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import type { Response } from "express";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { Idempotency } from "../../common/idempotency.service";
import { normalizeVoiceMime, type UploadedVoiceFile } from "./audio";
import { ListOrderMessagesDto, SendLocationMessageDto, SendTextMessageDto, SendVoiceMessageDto } from "./chat.dto";
import { ChatService } from "./chat.service";
import { VoiceUploadInterceptor } from "./voice-upload.interceptor";

@Controller("orders/:orderId/messages")
@Roles("CUSTOMER", "RIDER", "ADMIN")
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly idempotency: Idempotency,
  ) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @Query() query: ListOrderMessagesDto,
  ) {
    return this.chat.listMessages(orderId, user, query.limit, query.before);
  }

  @Post()
  @Roles("CUSTOMER", "RIDER")
  async sendText(
    @CurrentUser() user: AuthUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @Body() body: SendTextMessageDto,
    @Headers("idempotency-key") key?: string,
  ) {
    const result = await this.idempotency.run(
      key,
      user.id,
      `POST /orders/${orderId}/messages`,
      { orderId, body: body.body },
      async () => ({
        status: 201,
        body: await this.chat.sendText(orderId, user, body.body),
      }),
    );
    return result.body;
  }

  @Post("location")
  @Roles("CUSTOMER", "RIDER")
  async sendLocation(
    @CurrentUser() user: AuthUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @Body() body: SendLocationMessageDto,
    @Headers("idempotency-key") key?: string,
  ) {
    const result = await this.idempotency.run(
      key,
      user.id,
      `POST /orders/${orderId}/messages/location`,
      { orderId, body },
      async () => ({
        status: 201,
        body: await this.chat.sendLocation(orderId, user, body),
      }),
    );
    return result.body;
  }

  @Post("voice")
  @Roles("CUSTOMER", "RIDER")
  @UseInterceptors(VoiceUploadInterceptor)
  async sendVoice(
    @CurrentUser() user: AuthUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @UploadedFile() file: UploadedVoiceFile | undefined,
    @Body() body: SendVoiceMessageDto,
    @Headers("idempotency-key") key?: string,
  ) {
    const audioSha256 = file?.buffer
      ? createHash("sha256").update(file.buffer).digest("hex")
      : null;
    const result = await this.idempotency.run(
      key,
      user.id,
      `POST /orders/${orderId}/messages/voice`,
      {
        orderId,
        durationMs: body.durationMs,
        mime: normalizeVoiceMime(file?.mimetype),
        audioSha256,
      },
      async () => ({
        status: 201,
        body: await this.chat.sendVoice(orderId, user, file, body.durationMs),
      }),
    );
    return result.body;
  }

  @Get(":messageId/audio")
  async audio(
    @CurrentUser() user: AuthUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @Param("messageId", new ParseUUIDPipe()) messageId: string,
    @Res() response: Response,
  ): Promise<void> {
    const audio = await this.chat.voiceAudio(orderId, messageId, user);
    response.status(200);
    response.setHeader("Content-Type", audio.mime);
    response.setHeader("Content-Length", audio.bytes.length);
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Accept-Ranges", "none");
    response.end(audio.bytes);
  }
}
