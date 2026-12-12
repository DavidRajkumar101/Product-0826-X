import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { isUUID } from "class-validator";
import type { Request } from "express";
import type { Observable } from "rxjs";
import type { AuthUser } from "../../common/auth";
import { AppError } from "../../common/errors";
import { MAX_VOICE_BYTES, normalizeVoiceMime } from "./audio";
import { ChatService } from "./chat.service";

const MultipartVoiceUpload = FileInterceptor("audio", {
  // With neither dest nor storage configured, Multer uses MemoryStorage.
  // Client filenames are never used and no upload is written to a path.
  limits: {
    fileSize: MAX_VOICE_BYTES,
    files: 1,
    fields: 1,
    parts: 2,
    fieldSize: 32,
    fieldNameSize: 32,
    headerPairs: 100,
  },
  fileFilter: (_request, file, callback) => {
    if (!normalizeVoiceMime(file.mimetype)) {
      callback(
        AppError.badRequest(
          "unsupported_audio_mime",
          "Audio must be WebM, Ogg, MP4, or MPEG audio",
        ),
        false,
      );
      return;
    }
    callback(null, true);
  },
});

@Injectable()
export class VoiceUploadInterceptor implements NestInterceptor {
  private readonly upload: NestInterceptor = new MultipartVoiceUpload();

  constructor(private readonly chat: ChatService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (!request.user) throw AppError.unauthorized("unauthenticated", "Authentication required");
    const orderId = request.params.orderId;
    if (typeof orderId !== "string" || !isUUID(orderId)) {
      throw AppError.badRequest("invalid_order_id", "orderId must be a UUID");
    }

    // Reject non-participants before buffering their upload. The service checks
    // again before insert so its mutation methods remain safe independently.
    await this.chat.assertOrderAccess(orderId, request.user, "send");
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      throw this.mapUploadError(error);
    }
  }

  private mapUploadError(error: unknown): unknown {
    if (!(error instanceof Error) || error.name !== "MulterError") return error;
    const code = (error as Error & { code?: string }).code;
    if (code === "LIMIT_FILE_SIZE") {
      return new AppError("voice_too_large", "Voice messages must be at most 2 MiB", 413, {
        maxBytes: MAX_VOICE_BYTES,
      });
    }
    return AppError.badRequest(
      "invalid_voice_upload",
      "Upload one audio field and one durationMs field; no other multipart fields are allowed",
      { reason: code ?? "multipart_invalid" },
    );
  }
}
