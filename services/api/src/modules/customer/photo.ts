import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Observable } from "rxjs";
import { AppError } from "../../common/errors";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export type PhotoMime = "image/jpeg" | "image/png" | "image/webp";

export interface UploadedPhotoFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

const MultipartPhotoUpload = FileInterceptor("photo", {
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0, parts: 1, headerPairs: 100 },
  fileFilter: (_request, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(AppError.badRequest("unsupported_photo_type", "Photo must be JPEG, PNG or WebP"), false);
      return;
    }
    callback(null, true);
  },
});

@Injectable()
export class PhotoUploadInterceptor implements NestInterceptor {
  private readonly upload: NestInterceptor = new MultipartPhotoUpload();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      if (error instanceof Error && error.name === "MulterError") {
        const code = (error as Error & { code?: string }).code;
        if (code === "LIMIT_FILE_SIZE") {
          throw new AppError("photo_too_large", "Profile photos must be at most 2 MiB", 413);
        }
        throw AppError.badRequest("invalid_photo_upload", "Upload one photo field and no other fields");
      }
      throw error;
    }
  }
}

/** Validate file signatures rather than trusting the multipart MIME or filename. */
export function validatePhoto(file: UploadedPhotoFile | undefined): { bytes: Buffer; mime: PhotoMime } {
  if (!file?.buffer?.length) throw AppError.badRequest("photo_required", "Choose a profile photo");
  if (file.buffer.length > MAX_PHOTO_BYTES) {
    throw new AppError("photo_too_large", "Profile photos must be at most 2 MiB", 413);
  }
  const bytes = file.buffer;
  let mime: PhotoMime | null = null;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    mime = "image/jpeg";
  } else if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    mime = "image/png";
  } else if (
    bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    mime = "image/webp";
  }
  if (!mime || file.mimetype !== mime) {
    throw AppError.badRequest("invalid_photo_content", "The file contents do not match a JPEG, PNG or WebP image");
  }
  return { bytes, mime };
}
