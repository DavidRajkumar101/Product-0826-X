import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Observable } from "rxjs";
import { AppError } from "../../common/errors";

export const MAX_KYC_DOCUMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export interface UploadedKycFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

const MultipartDocumentUpload = FileInterceptor("document", {
  limits: {
    fileSize: MAX_KYC_DOCUMENT_BYTES,
    files: 1,
    fields: 1,
    parts: 2,
    fieldSize: 16,
    fieldNameSize: 32,
    headerPairs: 100,
  },
  fileFilter: (_request, file, callback) => {
    if (!ALLOWED_MIMES.includes(file.mimetype)) {
      callback(AppError.badRequest("unsupported_document_type", "Document must be JPG, PNG or PDF"), false);
      return;
    }
    callback(null, true);
  },
});

@Injectable()
export class DocumentUploadInterceptor implements NestInterceptor {
  private readonly upload: NestInterceptor = new MultipartDocumentUpload();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      if (error instanceof Error && error.name === "MulterError") {
        const code = (error as Error & { code?: string }).code;
        if (code === "LIMIT_FILE_SIZE") {
          throw new AppError("document_too_large", "Documents must be at most 5 MiB", 413);
        }
        throw AppError.badRequest(
          "invalid_document_upload",
          "Upload one document and optionally testDocument=true; no other fields are allowed",
        );
      }
      throw error;
    }
  }
}

export function validateDocument(
  file: UploadedKycFile | undefined,
  kind: "KYC" | "SHOP_PHOTO",
  testDeclaration: unknown,
  testMode: boolean,
): { bytes: Buffer; mime: string } {
  if (!file?.buffer?.length) throw AppError.badRequest("document_required", "Choose a document to upload");
  if (file.buffer.length > MAX_KYC_DOCUMENT_BYTES) {
    throw new AppError("document_too_large", "Documents must be at most 5 MiB", 413);
  }
  if (testMode && testDeclaration !== "true") {
    throw AppError.badRequest(
      "test_declaration_required",
      "This environment accepts only explicitly declared fake test documents",
    );
  }
  const bytes = file.buffer;
  let mime: string | null = null;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    mime = "image/jpeg";
  } else if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    mime = "image/png";
  } else if (bytes.length >= 5 && bytes.subarray(0, 5).toString("ascii") === "%PDF-") {
    mime = "application/pdf";
  } else if (
    kind === "SHOP_PHOTO" && bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    mime = "image/webp";
  }
  if (!mime || file.mimetype !== mime || (kind === "KYC" && mime === "image/webp")) {
    throw AppError.badRequest("invalid_document_content", "The file contents do not match an allowed document type");
  }
  return { bytes, mime };
}
