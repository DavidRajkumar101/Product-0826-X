import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { AppError } from "../../common/errors";
import { RealtimeGateway } from "../../common/realtime.gateway";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";
import { KycCryptoService } from "./kyc-crypto.service";

export type KycStatus = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
export type KycDocumentType = "DRIVING_LICENCE" | "RC_BOOK" | "ADDRESS_PROOF" | "AADHAAR";

const RIDER_DOCUMENTS: KycDocumentType[] = ["DRIVING_LICENCE", "RC_BOOK", "ADDRESS_PROOF", "AADHAAR"];
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

interface DocumentRow {
  id: string;
  owner_user_id: string;
  shop_id: string | null;
  subject_type: "RIDER" | "MERCHANT";
  document_type: KycDocumentType;
  mime: string;
  size_bytes: number;
  sha256: string;
  is_test: boolean;
  is_current: boolean;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUPERSEDED";
  rejection_note: string | null;
  uploaded_at: Date;
  reviewed_by: string | null;
  reviewed_at: Date | null;
}

interface RiderRow {
  user_id: string;
  display_name: string | null;
  vehicle_type: string;
  vehicle_registration: string | null;
  local_address: string | null;
  kyc_status: KycStatus;
  is_online: boolean;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  submitted_at: Date | null;
}

interface ShopRow {
  id: string;
  owner_user_id: string;
  photo_data?: Buffer | null;
  name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  address_line: string;
  area: string | null;
  city: string;
  pincode: string | null;
  lat: number;
  lng: number;
  status: KycStatus;
  is_active: boolean;
  is_open: boolean;
  photo_mime: string | null;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  submitted_at: Date | null;
  created_at: Date;
}

function presentDocument(row: DocumentRow) {
  return {
    id: row.id,
    type: row.document_type,
    status: row.status,
    rejectionNote: row.rejection_note,
    mime: row.mime,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    isTest: row.is_test,
    uploadedAt: row.uploaded_at,
    reviewedAt: row.reviewed_at,
  };
}

@Injectable()
export class KycService {
  constructor(
    private readonly db: Db,
    private readonly crypto: KycCryptoService,
    private readonly realtime: RealtimeGateway,
    private readonly config: AppConfig,
  ) {}

  private uploadMode(): { enabled: boolean; isTest: boolean } {
    const testMode = this.config.kycTestMode;
    const realMode = this.config.kycAllowRealDocuments;
    if (realMode) {
      const ready = Boolean(process.env.KYC_MASTER_KEY) &&
        !this.config.otpDevMode &&
        this.config.jwtSecret.length >= 32 &&
        this.config.jwtSecret !== "dev-only-change-me" &&
        this.config.kycHttpsConfirmed &&
        this.config.kycBackupsConfirmed;
      if (!ready) {
        throw AppError.forbidden(
          "kyc_production_gate",
          "Real KYC is disabled until encryption, admin OTP, JWT, HTTPS and backup requirements are configured",
        );
      }
      return { enabled: true, isTest: false };
    }
    return { enabled: testMode, isTest: true };
  }

  private assertUploadAllowed(): boolean {
    const mode = this.uploadMode();
    if (!mode.enabled) {
      throw AppError.forbidden("kyc_uploads_disabled", "KYC uploads are disabled in this environment");
    }
    return mode.isTest;
  }

  private testModePublic(): boolean {
    return !this.config.kycAllowRealDocuments;
  }

  private async audit(
    client: PoolClient,
    actor: { id: string; role: string },
    action: string,
    entity: "rider" | "shop" | "kyc_document",
    entityId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await client.query(
      `INSERT INTO audit_logs (actor_id, actor_role, action, entity, entity_id, payload)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
      [actor.id, actor.role, action, entity, entityId, JSON.stringify(payload)],
    );
  }

  private async documents(ownerUserId: string, shopId?: string): Promise<DocumentRow[]> {
    return this.db.query<DocumentRow>(
      `SELECT id, owner_user_id, shop_id, subject_type, document_type, mime, size_bytes, sha256,
              is_test, is_current, status, rejection_note, uploaded_at, reviewed_by, reviewed_at
         FROM kyc_documents
        WHERE owner_user_id = $1 AND shop_id ${shopId ? "= $2" : "IS NULL"} AND is_current
        ORDER BY uploaded_at DESC`,
      shopId ? [ownerUserId, shopId] : [ownerUserId],
    );
  }

  private async rider(userId: string): Promise<RiderRow> {
    const rider = await this.db.one<RiderRow>("SELECT * FROM rider_profiles WHERE user_id = $1", [userId]);
    if (!rider) throw AppError.notFound("rider_profile_missing", "Rider profile not found");
    return rider;
  }

  async riderOnboarding(userId: string) {
    const rider = await this.rider(userId);
    return {
      displayName: rider.display_name ?? "",
      vehicleType: rider.vehicle_type,
      vehicleRegistration: rider.vehicle_registration ?? "",
      localAddress: rider.local_address ?? "",
      kycStatus: rider.kyc_status,
      reviewNote: rider.review_note,
      submittedAt: rider.submitted_at,
      reviewedAt: rider.reviewed_at,
      documents: (await this.documents(userId)).map(presentDocument),
      testMode: this.testModePublic(),
    };
  }

  async updateRider(userId: string, input: {
    displayName?: string;
    vehicleType?: string;
    vehicleRegistration?: string;
    localAddress?: string;
  }) {
    const rider = await this.rider(userId);
    if (!["DRAFT", "REJECTED"].includes(rider.kyc_status)) {
      throw AppError.conflict("review_locked", "Details cannot be edited while review is pending or approved");
    }
    const displayName = input.displayName !== undefined ? input.displayName.trim() : rider.display_name;
    const vehicleType = input.vehicleType !== undefined ? input.vehicleType.trim().toUpperCase() : rider.vehicle_type;
    const registration = input.vehicleRegistration !== undefined
      ? input.vehicleRegistration.trim().toUpperCase()
      : rider.vehicle_registration;
    const localAddress = input.localAddress !== undefined ? input.localAddress.trim() : rider.local_address;
    if (!displayName || displayName.length > 80 || !registration || registration.length > 24 || (localAddress?.length ?? 0) > 300) {
      throw AppError.badRequest("invalid_rider_details", "Check rider name, vehicle registration and local address");
    }
    if (!['BIKE', 'SCOOTER', 'BICYCLE', 'OTHER'].includes(vehicleType)) {
      throw AppError.badRequest("invalid_vehicle_type", "Choose a supported vehicle type");
    }
    await this.db.tx(async (client) => {
      const current = await client.query<{ kyc_status: KycStatus }>(
        "SELECT kyc_status FROM rider_profiles WHERE user_id = $1 FOR UPDATE",
        [userId],
      );
      if (!current.rows[0] || !["DRAFT", "REJECTED"].includes(current.rows[0].kyc_status)) {
        throw AppError.conflict("review_locked", "Details cannot be edited while review is pending or approved");
      }
      await client.query(
        `UPDATE rider_profiles SET display_name = $2, vehicle_type = $3,
           vehicle_registration = $4, local_address = $5, updated_at = now() WHERE user_id = $1`,
        [userId, displayName, vehicleType, registration, localAddress || null],
      );
    });
    return this.riderOnboarding(userId);
  }

  private async saveDocument(
    ownerUserId: string,
    shopId: string | null,
    subjectType: "RIDER" | "MERCHANT",
    documentType: KycDocumentType,
    file: { bytes: Buffer; mime: string },
    actor: { id: string; role: string },
    hooks?: {
      guard?: (client: PoolClient) => Promise<void>;
      after?: (client: PoolClient) => Promise<void>;
    },
  ) {
    const isTest = this.assertUploadAllowed();
    if (isTest && file.mime === "application/octet-stream") {
      throw AppError.badRequest("test_declaration_required", "Declare this as a fake test document");
    }
    const id = randomUUID();
    const encrypted = this.crypto.encrypt(
      { id, ownerUserId, shopId, documentType },
      file.bytes,
    );
    return this.db.tx(async (client) => {
      await hooks?.guard?.(client);
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${ownerUserId}:${shopId ?? ZERO_UUID}:${documentType}`]);
      const typeParameter = shopId ? "$3" : "$2";
      const previous = await client.query<{ id: string }>(
        `SELECT id FROM kyc_documents
          WHERE owner_user_id = $1 AND shop_id ${shopId ? "= $2" : "IS NULL"}
            AND document_type = ${typeParameter} AND is_current FOR UPDATE`,
        shopId ? [ownerUserId, shopId, documentType] : [ownerUserId, documentType],
      );
      await client.query(
        `UPDATE kyc_documents SET is_current = false, status = 'SUPERSEDED'
          WHERE owner_user_id = $1 AND shop_id ${shopId ? "= $2" : "IS NULL"}
            AND document_type = ${typeParameter} AND is_current`,
        shopId ? [ownerUserId, shopId, documentType] : [ownerUserId, documentType],
      );
      await client.query(
        `INSERT INTO kyc_documents
          (id, owner_user_id, shop_id, subject_type, document_type, ciphertext, iv, auth_tag,
           key_version, mime, size_bytes, sha256, is_test, is_current, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true,'PENDING')`,
        [
          id, ownerUserId, shopId, subjectType, documentType, encrypted.ciphertext,
          encrypted.iv, encrypted.authTag, encrypted.keyVersion, file.mime,
          file.bytes.length, encrypted.sha256, isTest,
        ],
      );
      await hooks?.after?.(client);
      const entity = subjectType === "RIDER" ? "rider" : "shop";
      const entityId = subjectType === "RIDER" ? ownerUserId : shopId ?? ownerUserId;
      await this.audit(client, actor, "kyc.document.uploaded", entity, entityId, {
        documentId: id,
        documentType,
        replaces: previous.rows[0]?.id ?? null,
        isTest,
      });
      return { id, type: documentType, status: "PENDING", isTest };
    });
  }

  async uploadRiderDocument(userId: string, type: KycDocumentType, file: { bytes: Buffer; mime: string }) {
    if (!RIDER_DOCUMENTS.includes(type)) throw AppError.badRequest("invalid_document_type", "Unknown rider document");
    const result = await this.saveDocument(
      userId,
      null,
      "RIDER",
      type,
      file,
      { id: userId, role: "RIDER" },
      {
        guard: async (client) => {
          const current = await client.query<{ kyc_status: KycStatus }>(
            "SELECT kyc_status FROM rider_profiles WHERE user_id = $1 FOR UPDATE",
            [userId],
          );
          if (!current.rows[0] || !["DRAFT", "REJECTED"].includes(current.rows[0].kyc_status)) {
            throw AppError.conflict("review_locked", "Documents cannot be replaced while review is pending or approved");
          }
        },
      },
    );
    return { ...result, onboarding: await this.riderOnboarding(userId) };
  }

  private assertRiderComplete(rider: RiderRow, documents: DocumentRow[]): void {
    const missing: string[] = [];
    if (!rider.display_name?.trim()) missing.push("display_name");
    if (!rider.vehicle_registration?.trim()) missing.push("vehicle_registration");
    if (!rider.local_address?.trim()) missing.push("local_address");
    for (const type of RIDER_DOCUMENTS) {
      const current = documents.find((document) => document.document_type === type);
      if (!current || current.status === "REJECTED") missing.push(type);
    }
    if (missing.length) {
      throw AppError.conflict("kyc_incomplete", "Complete rider details and all required documents before submission", { missing });
    }
  }

  async submitRider(userId: string) {
    await this.db.tx(async (client) => {
      const result = await client.query<RiderRow>("SELECT * FROM rider_profiles WHERE user_id = $1 FOR UPDATE", [userId]);
      const rider = result.rows[0];
      if (!rider) throw AppError.notFound("rider_profile_missing", "Rider profile not found");
      if (!["DRAFT", "REJECTED"].includes(rider.kyc_status)) {
        throw AppError.conflict("review_locked", `Rider application is ${rider.kyc_status.toLowerCase()}`);
      }
      const documents = await client.query<DocumentRow>(
        "SELECT * FROM kyc_documents WHERE owner_user_id = $1 AND shop_id IS NULL AND is_current",
        [userId],
      );
      this.assertRiderComplete(rider, documents.rows);
      await client.query(
        `UPDATE rider_profiles SET kyc_status = 'PENDING', submitted_at = now(),
           review_note = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_at = now() WHERE user_id = $1`,
        [userId],
      );
      await this.audit(client, { id: userId, role: "RIDER" }, "kyc.rider.submitted", "rider", userId, {
        documentCount: documents.rows.length,
        testMode: this.testModePublic(),
      });
    });
    return this.riderOnboarding(userId);
  }

  async merchantOnboarding(userId: string) {
    await this.db.query("INSERT INTO merchant_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [userId]);
    const owner = await this.db.one<{ owner_name: string | null }>(
      "SELECT owner_name FROM merchant_profiles WHERE user_id = $1",
      [userId],
    );
    const shops = await this.db.query<ShopRow>(
      "SELECT * FROM shops WHERE owner_user_id = $1 ORDER BY created_at",
      [userId],
    );
    return {
      ownerName: owner?.owner_name ?? "",
      aadhaar: (await this.documents(userId)).map(presentDocument),
      shops: shops.map((shop) => this.presentShop(shop)),
      testMode: this.testModePublic(),
    };
  }

  private presentShop(shop: ShopRow) {
    return {
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      description: shop.description,
      phone: shop.phone,
      addressLine: shop.address_line,
      area: shop.area,
      city: shop.city,
      pincode: shop.pincode,
      lat: shop.lat,
      lng: shop.lng,
      status: shop.status,
      isActive: shop.is_active,
      isOpen: shop.is_open,
      hasPhoto: Boolean(shop.photo_mime),
      reviewNote: shop.review_note,
      submittedAt: shop.submitted_at,
      reviewedAt: shop.reviewed_at,
    };
  }

  async updateOwner(userId: string, rawName: string) {
    const ownerName = rawName.trim();
    if (!ownerName || ownerName.length > 80) {
      throw AppError.badRequest("invalid_owner_name", "Owner name must be between 1 and 80 characters");
    }
    await this.db.tx(async (client) => {
      await client.query("SELECT id FROM shops WHERE owner_user_id = $1 FOR UPDATE", [userId]);
      const previous = await client.query<{ owner_name: string | null }>(
        "SELECT owner_name FROM merchant_profiles WHERE user_id = $1",
        [userId],
      );
      await client.query(
        `INSERT INTO merchant_profiles (user_id, owner_name) VALUES ($1,$2)
         ON CONFLICT (user_id) DO UPDATE SET owner_name = EXCLUDED.owner_name, updated_at = now()`,
        [userId, ownerName],
      );
      // Changing verified identity closes approved shops for a fresh review.
      if (previous.rows[0]?.owner_name !== ownerName) {
        await client.query(
          `UPDATE shops SET status = 'DRAFT', is_open = false, submitted_at = NULL
            WHERE owner_user_id = $1 AND status IN ('APPROVED','PENDING')`,
          [userId],
        );
      }
      await this.audit(client, { id: userId, role: "MERCHANT" }, "kyc.owner.updated", "shop", userId, {});
    });
    return this.merchantOnboarding(userId);
  }

  async uploadOwnerAadhaar(userId: string, file: { bytes: Buffer; mime: string }) {
    const result = await this.saveDocument(
      userId,
      null,
      "MERCHANT",
      "AADHAAR",
      file,
      { id: userId, role: "MERCHANT" },
      {
        guard: async (client) => {
          const pending = await client.query(
            "SELECT id FROM shops WHERE owner_user_id = $1 AND status = 'PENDING' FOR UPDATE",
            [userId],
          );
          if (pending.rowCount) {
            throw AppError.conflict("review_locked", "Aadhaar cannot be replaced while a shop review is pending");
          }
        },
        after: async (client) => {
          await client.query(
            "UPDATE shops SET status = 'DRAFT', is_open = false, submitted_at = NULL WHERE owner_user_id = $1 AND status = 'APPROVED'",
            [userId],
          );
        },
      },
    );
    return { ...result, onboarding: await this.merchantOnboarding(userId) };
  }

  private async ownedShop(userId: string, shopId: string): Promise<ShopRow> {
    const shop = await this.db.one<ShopRow>(
      "SELECT * FROM shops WHERE id = $1 AND owner_user_id = $2",
      [shopId, userId],
    );
    if (!shop) throw AppError.notFound("shop_not_found", "Shop not found for this merchant");
    return shop;
  }

  async uploadShopPhoto(userId: string, shopId: string, file: { bytes: Buffer; mime: string }) {
    const isTest = this.assertUploadAllowed();
    await this.db.tx(async (client) => {
      const current = await client.query<{ status: KycStatus }>(
        "SELECT status FROM shops WHERE id = $1 AND owner_user_id = $2 FOR UPDATE",
        [shopId, userId],
      );
      if (!current.rows[0] || !["DRAFT", "REJECTED"].includes(current.rows[0].status)) {
        throw AppError.conflict("review_locked", "Photo cannot be replaced while review is pending or approved");
      }
      await client.query(
        "UPDATE shops SET photo_data = $3, photo_mime = $4 WHERE id = $1 AND owner_user_id = $2",
        [shopId, userId, file.bytes, file.mime],
      );
      await this.audit(client, { id: userId, role: "MERCHANT" }, "kyc.shop.photo_uploaded", "shop", shopId, {
        mime: file.mime,
        sizeBytes: file.bytes.length,
        isTest,
      });
    });
    return this.merchantOnboarding(userId);
  }

  private async assertShopCompleteTx(client: PoolClient, shop: ShopRow): Promise<void> {
    const owner = await client.query<{ owner_name: string | null }>(
      "SELECT owner_name FROM merchant_profiles WHERE user_id = $1",
      [shop.owner_user_id],
    );
    const aadhaar = await client.query<DocumentRow>(
      `SELECT * FROM kyc_documents WHERE owner_user_id = $1 AND shop_id IS NULL
         AND subject_type = 'MERCHANT' AND document_type = 'AADHAAR' AND is_current`,
      [shop.owner_user_id],
    );
    const missing: string[] = [];
    if (!owner.rows[0]?.owner_name?.trim()) missing.push("owner_name");
    if (!shop.name.trim() || !shop.phone?.trim() || !shop.address_line.trim() || !shop.pincode?.trim()) {
      missing.push("shop_details");
    }
    if (!Number.isFinite(shop.lat) || !Number.isFinite(shop.lng)) missing.push("shop_pin");
    if (!shop.photo_mime) missing.push("SHOP_PHOTO");
    if (!aadhaar.rows[0] || aadhaar.rows[0].status === "REJECTED") missing.push("AADHAAR");
    if (missing.length) {
      throw AppError.conflict("kyc_incomplete", "Complete owner, shop, photo and Aadhaar requirements", { missing });
    }
  }

  async submitShop(userId: string, shopId: string) {
    await this.db.tx(async (client) => {
      const result = await client.query<ShopRow>(
        "SELECT * FROM shops WHERE id = $1 AND owner_user_id = $2 FOR UPDATE",
        [shopId, userId],
      );
      const shop = result.rows[0];
      if (!shop) throw AppError.notFound("shop_not_found", "Shop not found for this merchant");
      if (!["DRAFT", "REJECTED"].includes(shop.status)) {
        throw AppError.conflict("review_locked", `Shop application is ${shop.status.toLowerCase()}`);
      }
      await this.assertShopCompleteTx(client, shop);
      await client.query(
        `UPDATE shops SET status = 'PENDING', submitted_at = now(), review_note = NULL,
           reviewed_by = NULL, reviewed_at = NULL, updated_at = now() WHERE id = $1`,
        [shopId],
      );
      await this.audit(client, { id: userId, role: "MERCHANT" }, "kyc.shop.submitted", "shop", shopId, {
        testMode: this.testModePublic(),
      });
    });
    return this.merchantOnboarding(userId);
  }

  async listRiders(status?: KycStatus) {
    return this.db.query(
      `SELECT rp.user_id, u.phone, rp.display_name, rp.vehicle_type, rp.vehicle_registration,
              rp.kyc_status, rp.is_online, rp.submitted_at, rp.reviewed_at,
              (SELECT count(*)::int FROM kyc_documents d WHERE d.owner_user_id = rp.user_id AND d.shop_id IS NULL AND d.is_current) AS document_count,
              (SELECT count(*)::int FROM kyc_documents d WHERE d.owner_user_id = rp.user_id AND d.shop_id IS NULL AND d.is_current AND d.status = 'REJECTED') AS rejected_count
         FROM rider_profiles rp JOIN users u ON u.id = rp.user_id
        ${status ? "WHERE rp.kyc_status = $1" : ""}
        ORDER BY rp.submitted_at NULLS LAST, rp.created_at DESC LIMIT 100`,
      status ? [status] : [],
    );
  }

  async riderDetail(userId: string) {
    const rider = await this.rider(userId);
    const user = await this.db.one<{ phone: string }>("SELECT phone FROM users WHERE id = $1", [userId]);
    return { userId, ...await this.riderOnboarding(userId), phone: user?.phone, isOnline: rider.is_online };
  }

  async listShops(status?: KycStatus) {
    return this.db.query(
      `SELECT s.id, s.name, s.area, s.status, s.is_open, s.photo_mime, s.submitted_at, s.reviewed_at,
              u.phone AS owner_phone, mp.owner_name,
              (SELECT count(*)::int FROM kyc_documents d WHERE d.owner_user_id = s.owner_user_id
                 AND d.shop_id IS NULL AND d.subject_type = 'MERCHANT' AND d.document_type = 'AADHAAR' AND d.is_current) AS aadhaar_count
         FROM shops s JOIN users u ON u.id = s.owner_user_id
         LEFT JOIN merchant_profiles mp ON mp.user_id = s.owner_user_id
        ${status ? "WHERE s.status = $1" : ""}
        ORDER BY s.submitted_at NULLS LAST, s.created_at DESC LIMIT 100`,
      status ? [status] : [],
    );
  }

  async shopDetail(shopId: string) {
    const shop = await this.ownedShop((await this.ownedShopOwner(shopId)), shopId);
    const owner = await this.db.one<{ owner_name: string | null; phone: string }>(
      `SELECT mp.owner_name, u.phone FROM users u LEFT JOIN merchant_profiles mp ON mp.user_id = u.id WHERE u.id = $1`,
      [shop.owner_user_id],
    );
    return {
      ...this.presentShop(shop),
      ownerName: owner?.owner_name ?? "",
      ownerPhone: owner?.phone,
      aadhaar: (await this.documents(shop.owner_user_id)).map(presentDocument),
      photo: shop.photo_mime ? {
        id: "",
        type: "SHOP_PHOTO",
        status: shop.status === "APPROVED" ? "APPROVED" : shop.status === "REJECTED" ? "REJECTED" : "PENDING",
        rejectionNote: shop.review_note,
        mime: shop.photo_mime,
        sizeBytes: shop.photo_data?.length ?? null,
        isTest: this.testModePublic(),
        uploadedAt: shop.submitted_at ?? shop.created_at,
      } : null,
    };
  }

  private async ownedShopOwner(shopId: string): Promise<string> {
    const shop = await this.db.one<{ owner_user_id: string }>("SELECT owner_user_id FROM shops WHERE id = $1", [shopId]);
    if (!shop) throw AppError.notFound("shop_not_found", "Shop not found");
    return shop.owner_user_id;
  }

  async reviewDocument(actorId: string, documentId: string, status: "APPROVED" | "REJECTED", note?: string) {
    if (status === "REJECTED" && (!note?.trim() || note.trim().length < 3)) {
      throw AppError.badRequest("review_note_required", "Add a rejection note");
    }
    let affectedRiderId: string | undefined;
    await this.db.tx(async (client) => {
      const result = await client.query<DocumentRow & { ciphertext: Buffer; iv: Buffer; auth_tag: Buffer }>(
        "SELECT * FROM kyc_documents WHERE id = $1 FOR UPDATE",
        [documentId],
      );
      const document = result.rows[0];
      if (!document) throw AppError.notFound("document_not_found", "KYC document not found");
      if (!document.is_current || document.status === "SUPERSEDED") {
        throw AppError.conflict("document_superseded", "Only the current document can be reviewed");
      }
      await client.query(
        `UPDATE kyc_documents SET status = $2, rejection_note = $3,
           reviewed_by = $4, reviewed_at = now() WHERE id = $1`,
        [documentId, status, status === "REJECTED" ? note!.trim() : null, actorId],
      );
      await this.audit(client, { id: actorId, role: "ADMIN" }, "kyc.document.reviewed", "kyc_document", documentId, {
        status,
        note: note?.trim() || null,
        documentType: document.document_type,
      });
      if (status === "REJECTED") {
        if (document.subject_type === "RIDER") {
          affectedRiderId = document.owner_user_id;
          await client.query(
            `UPDATE rider_profiles SET kyc_status = 'REJECTED', is_online = false,
               review_note = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now() WHERE user_id = $1`,
            [document.owner_user_id, note!.trim(), actorId],
          );
          await this.audit(client, { id: actorId, role: "ADMIN" }, "kyc.rider.rejected", "rider", document.owner_user_id, {
            documentId,
            note: note!.trim(),
          });
        } else {
          await client.query(
            `UPDATE shops SET status = 'REJECTED', is_open = false, review_note = $2,
               reviewed_by = $3, reviewed_at = now(), updated_at = now()
             WHERE owner_user_id = $1 AND status IN ('PENDING','APPROVED')`,
            [document.owner_user_id, note!.trim(), actorId],
          );
          await this.audit(client, { id: actorId, role: "ADMIN" }, "kyc.owner.rejected", "shop", document.owner_user_id, {
            documentId,
            note: note!.trim(),
          });
        }
      }
    });
    await this.refreshRiderEligibility(affectedRiderId);
    return { ok: true };
  }

  async reviewRider(actorId: string, userId: string, status: "APPROVED" | "REJECTED" | "SUSPENDED", note?: string) {
    if (status === "REJECTED" && (!note?.trim() || note.trim().length < 3)) {
      throw AppError.badRequest("review_note_required", "Add a rejection note");
    }
    await this.db.tx(async (client) => {
      const result = await client.query<RiderRow>("SELECT * FROM rider_profiles WHERE user_id = $1 FOR UPDATE", [userId]);
      const rider = result.rows[0];
      if (!rider) throw AppError.notFound("rider_profile_missing", "Rider profile not found");
      const documents = await client.query<DocumentRow>(
        "SELECT * FROM kyc_documents WHERE owner_user_id = $1 AND shop_id IS NULL AND is_current FOR UPDATE",
        [userId],
      );
      const nextStatus = status === "APPROVED" ? "APPROVED" : status === "SUSPENDED" ? "SUSPENDED" : "REJECTED";
      if (status === "APPROVED") this.assertRiderComplete(rider, documents.rows);
      if (status === "SUSPENDED" && rider.kyc_status !== "APPROVED") {
        throw AppError.conflict("rider_not_approved", "Only an approved rider can be suspended");
      }
      await client.query(
        `UPDATE rider_profiles SET kyc_status = $2, review_note = $3,
           reviewed_by = $4, reviewed_at = now(), is_online = CASE WHEN $2 = 'APPROVED' THEN is_online ELSE false END,
           updated_at = now() WHERE user_id = $1`,
        [userId, nextStatus, note?.trim() || null, actorId],
      );
      await client.query(
        `UPDATE kyc_documents SET status = $2, rejection_note = $3, reviewed_by = $4, reviewed_at = now()
          WHERE owner_user_id = $1 AND shop_id IS NULL AND is_current`,
        [userId, status === "APPROVED" ? "APPROVED" : status === "REJECTED" ? "REJECTED" : "PENDING", status === "REJECTED" ? note!.trim() : null, actorId],
      );
      await this.audit(client, { id: actorId, role: "ADMIN" }, "kyc.rider.reviewed", "rider", userId, {
        status: nextStatus,
        note: note?.trim() || null,
      });
    });
    await this.refreshRiderEligibility(userId);
    return this.riderDetail(userId);
  }

  async reviewShop(actorId: string, shopId: string, status: "APPROVED" | "REJECTED" | "SUSPENDED", note?: string) {
    if (status === "REJECTED" && (!note?.trim() || note.trim().length < 3)) {
      throw AppError.badRequest("review_note_required", "Add a rejection note");
    }
    await this.db.tx(async (client) => {
      const result = await client.query<ShopRow>("SELECT * FROM shops WHERE id = $1 FOR UPDATE", [shopId]);
      const shop = result.rows[0];
      if (!shop) throw AppError.notFound("shop_not_found", "Shop not found");
      if (status === "APPROVED") await this.assertShopCompleteTx(client, shop);
      if (status === "SUSPENDED" && shop.status !== "APPROVED") {
        throw AppError.conflict("shop_not_approved", "Only an approved shop can be suspended");
      }
      const nextStatus = status === "APPROVED" ? "APPROVED" : status === "SUSPENDED" ? "SUSPENDED" : "REJECTED";
      await client.query(
        `UPDATE shops SET status = $2, review_note = $3, reviewed_by = $4, reviewed_at = now(),
           is_open = CASE WHEN $2 = 'APPROVED' THEN is_open ELSE false END,
           is_active = CASE WHEN $2 = 'REJECTED' THEN true ELSE is_active END,
           updated_at = now() WHERE id = $1`,
        [shopId, nextStatus, note?.trim() || null, actorId],
      );
      await client.query(
        `UPDATE kyc_documents SET status = $1, rejection_note = $2, reviewed_by = $3, reviewed_at = now()
          WHERE owner_user_id = $4 AND shop_id IS NULL AND subject_type = 'MERCHANT' AND document_type = 'AADHAAR' AND is_current`,
        [status === "APPROVED" ? "APPROVED" : status === "REJECTED" ? "REJECTED" : "PENDING", status === "REJECTED" ? note!.trim() : null, actorId, shop.owner_user_id],
      );
      await this.audit(client, { id: actorId, role: "ADMIN" }, "kyc.shop.reviewed", "shop", shopId, {
        status: nextStatus,
        note: note?.trim() || null,
      });
    });
    return this.shopDetail(shopId);
  }

  async documentContent(documentId: string): Promise<{ bytes: Buffer; mime: string }> {
    const row = await this.db.one<DocumentRow & { ciphertext: Buffer; iv: Buffer; auth_tag: Buffer; key_version: number }>(
      "SELECT * FROM kyc_documents WHERE id = $1",
      [documentId],
    );
    if (!row) throw AppError.notFound("document_not_found", "KYC document not found");
    const bytes = this.crypto.decrypt(
      {
        id: row.id,
        ownerUserId: row.owner_user_id,
        shopId: row.shop_id,
        documentType: row.document_type,
        keyVersion: row.key_version,
        iv: row.iv,
        authTag: row.auth_tag,
      },
      row.ciphertext,
    );
    return { bytes, mime: row.mime };
  }

  async shopPhoto(shopId: string, access: "PUBLIC" | "OWNER" | "ADMIN", userId?: string) {
    const shop = await this.db.one<ShopRow & { photo_data: Buffer }>(
      "SELECT * FROM shops WHERE id = $1",
      [shopId],
    );
    if (!shop || !shop.photo_mime || !shop.photo_data) throw AppError.notFound("photo_not_found", "Shop photo not found");
    if (access === "PUBLIC" && (shop.status !== "APPROVED" || !shop.is_active)) {
      throw AppError.notFound("photo_not_found", "Shop photo not found");
    }
    if (access === "OWNER" && shop.owner_user_id !== userId) {
      throw AppError.forbidden("shop_not_owned", "You cannot view this shop photo");
    }
    return { bytes: shop.photo_data, mime: shop.photo_mime };
  }

  async auditHistory(subjectType: "RIDER" | "SHOP", subjectId: string) {
    const entity = subjectType === "RIDER" ? "rider" : "shop";
    return this.db.query(
      `SELECT id, actor_id, actor_role, action, entity, entity_id, payload, created_at
         FROM audit_logs WHERE entity = $1 AND entity_id = $2
         ORDER BY created_at DESC LIMIT 100`,
      [entity, subjectId],
    );
  }

  private async refreshRiderEligibility(userId?: string): Promise<void> {
    if (!userId) return;
    const rider = await this.db.one<{ kyc_status: KycStatus; is_online: boolean }>(
      "SELECT kyc_status, is_online FROM rider_profiles WHERE user_id = $1",
      [userId],
    );
    if (rider) this.realtime.setRiderEligibility(userId, rider.kyc_status === "APPROVED" && rider.is_online);
  }
}
