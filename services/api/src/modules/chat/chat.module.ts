import { Module } from "@nestjs/common";
import { ChatController } from "./chat.controller";
import { ChatService } from "./chat.service";
import { VoiceUploadInterceptor } from "./voice-upload.interceptor";

@Module({
  controllers: [ChatController],
  providers: [ChatService, VoiceUploadInterceptor],
})
export class ChatModule {}
