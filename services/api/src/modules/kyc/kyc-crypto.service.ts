import { Injectable } from "@nestjs/common";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { AppError } from "../../common/errors";
import { AppConfig } from "../../config/app-config";

interface DocumentIdentity {
  id: string;
  ownerUserId: string;
  shopId: string | null;
  documentType: string;
}

interface EncryptedDocument {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
  sha256: string;
}

@Injectable()
export class KycCryptoService {
  readonly keyVersion: number;

  constructor(private readonly config: AppConfig) {
    this.keyVersion = config.kycKeyVersion;
    if (!Number.isInteger(this.keyVersion) || this.keyVersion < 1) {
      throw new Error("KYC_KEY_VERSION must be a positive integer");
    }
  }

  private key(): Buffer {
    const configured = process.env.KYC_MASTER_KEY?.trim();
    if (configured) {
      const key = Buffer.from(configured, "base64");
      if (key.length !== 32) throw new Error("KYC_MASTER_KEY must be a base64-encoded 32-byte key");
      return key;
    }
    if (this.config.kycTestMode && this.config.nodeEnv !== "production") {
      // Deterministic only for explicitly fake local/test documents. It is not a
      // production secret and real-document mode always requires KYC_MASTER_KEY.
      return createHash("sha256").update("nego-fake-kyc-documents-only").digest();
    }
    throw AppError.internal("kyc_key_missing", "KYC encryption is not configured");
  }

  private aad(identity: DocumentIdentity, keyVersion: number): Buffer {
    return Buffer.from(
      `nego-kyc-v${keyVersion}:${identity.id}:${identity.ownerUserId}:${identity.shopId ?? "owner"}:${identity.documentType}`,
      "utf8",
    );
  }

  encrypt(identity: DocumentIdentity, plaintext: Buffer): EncryptedDocument {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key(), iv);
    cipher.setAAD(this.aad(identity, this.keyVersion));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return {
      ciphertext,
      iv,
      authTag: cipher.getAuthTag(),
      keyVersion: this.keyVersion,
      sha256: createHash("sha256").update(plaintext).digest("hex"),
    };
  }

  decrypt(
    identity: DocumentIdentity & { keyVersion: number; iv: Buffer; authTag: Buffer },
    ciphertext: Buffer,
  ): Buffer {
    if (identity.keyVersion !== this.keyVersion) {
      throw AppError.badRequest("kyc_key_version_unsupported", "This document key version is not configured");
    }
    try {
      const decipher = createDecipheriv("aes-256-gcm", this.key(), identity.iv);
      decipher.setAAD(this.aad(identity, identity.keyVersion));
      decipher.setAuthTag(identity.authTag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      throw AppError.badRequest("document_decrypt_failed", "The encrypted document failed integrity validation");
    }
  }
}
