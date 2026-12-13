import { Module } from "@nestjs/common";
import { ChatController } from "./chat.controller";
import { ChatService } from "./chat.service";
import { LocationService } from "./location.service";
import { LocationsController } from "./locations.controller";
import { VoiceUploadInterceptor } from "./voice-upload.interceptor";

@Module({
  controllers: [ChatController, LocationsController],
  providers: [ChatService, LocationService, VoiceUploadInterceptor],
})
export class ChatModule {}
