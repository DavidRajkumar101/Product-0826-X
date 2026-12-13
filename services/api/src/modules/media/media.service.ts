import { createHash, createHmac, randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { AppConfig } from "../../config/app-config";
import { AppError } from "../../common/errors";
import { Db } from "../../db/db.service";

/**
 * Object media driver. MEDIA_DRIVER=r2 with full R2_* credentials uploads to
 * the bucket via SigV4 and serves public CDN URLs; anything else keeps bytes in
 * the media_files table (the always-available fallback). Callers only ever
 * deal with keys.
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly db: Db,
    private readonly config: AppConfig,
  ) {}

  get driver(): "db" | "r2" {
    return this.config.mediaDriver === "r2" &&
      this.config.r2AccountId && this.config.r2AccessKeyId &&
      this.config.r2SecretAccessKey && this.config.r2Bucket
      ? "r2"
      : "db";
  }

  /** Public URL for a key when on R2, otherwise null (bytes served from DB). */
  publicUrl(key: string): string | null {
    if (this.driver !== "r2") return null;
    const base = this.config.r2PublicBaseUrl.replace(/\/$/, "");
    return base ? `${base}/${key}` : null;
  }

  async store(prefix: string, bytes: Buffer, mime: string): Promise<string> {
    const key = `${prefix}/${randomUUID()}`;
    if (this.driver === "r2") {
      await this.putR2(key, bytes, mime);
      return key;
    }
    await this.db.query(
      "INSERT INTO media_files (key, mime, bytes, size_bytes) VALUES ($1, $2, $3, $4) ON CONFLICT (key) DO NOTHING",
      [key, mime, bytes, bytes.length],
    );
    return key;
  }

  async load(key: string): Promise<{ bytes: Buffer; mime: string }> {
    if (this.driver === "r2") {
      const { url, headers } = this.signR2("GET", key);
      const response = await fetch(url, { method: "GET", headers });
      if (!response.ok) throw AppError.notFound("media_not_found", "Media object not found");
      const bytes = Buffer.from(await response.arrayBuffer());
      return { bytes, mime: response.headers.get("content-type") ?? "application/octet-stream" };
    }
    const row = await this.db.one<{ mime: string; bytes: Buffer }>(
      "SELECT mime, bytes FROM media_files WHERE key = $1",
      [key],
    );
    if (!row) throw AppError.notFound("media_not_found", "Media object not found");
    return { bytes: row.bytes, mime: row.mime };
  }

  // ------------------------------------------------------------- R2 SigV4

  private async putR2(key: string, bytes: Buffer, mime: string): Promise<void> {
    const { url, headers } = this.signR2("PUT", key, bytes);
    headers.set("content-type", mime);
    headers.set("content-length", String(bytes.length));
    const response = await fetch(url, { method: "PUT", headers, body: bytes });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      this.logger.error(`R2 PUT failed: ${response.status} ${text.slice(0, 200)}`);
      throw AppError.internal("media_upload_failed", "Could not store the media object");
    }
  }

  /** Minimal AWS SigV4 for a single S3/R2 request. */
  private signR2(method: string, key: string, payload?: Buffer): { url: string; headers: Headers } {
    const { r2AccessKeyId: accessKey, r2SecretAccessKey: secret, r2Bucket: bucket, r2AccountId: account } = this.config;
    const region = "auto";
    const service = "s3";
    const now = new Date();
    const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = createHash("sha256").update(payload ?? Buffer.alloc(0)).digest("hex");
    const host = `${account}.r2.cloudflarestorage.com`;
    const canonicalUri = `/${bucket}/${key}`;
    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest = [method, canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
    const scope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
    const kDate = createHmac("sha256", `AWS4${secret}`).update(dateStamp).digest();
    const kRegion = createHmac("sha256", kDate).update(region).digest();
    const kService = createHmac("sha256", kRegion).update(service).digest();
    const kSigning = createHmac("sha256", kService).update("aws4_request").digest();
    const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
    const authorization =
      `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const headers = new Headers({
      host,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      authorization,
    });
    const url = `https://${host}/${bucket}/${key}`;
    return { url, headers };
  }
}
