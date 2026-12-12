import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import { AppError } from "../../common/errors";
import { Db } from "../../db/db.service";

export interface AddressInput {
  label?: string;
  line1?: string;
  line2?: string | null;
  area?: string | null;
  city?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
  deliveryInstructions?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  isDefault?: boolean;
}

interface AddressRow {
  id: string;
  customer_id: string;
  label: string;
  line1: string;
  line2: string | null;
  area: string | null;
  city: string;
  pincode: string | null;
  lat: number;
  lng: number;
  delivery_instructions: string | null;
  recipient_name: string | null;
  recipient_phone: string | null;
  is_default: boolean;
  created_at: Date;
}

interface NormalizedAddress {
  label: string;
  line1: string;
  line2: string | null;
  area: string | null;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  deliveryInstructions: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  isDefault: boolean;
}

function presentAddress(row: AddressRow) {
  return {
    id: row.id,
    label: row.label,
    line1: row.line1,
    line2: row.line2,
    area: row.area,
    city: row.city,
    pincode: row.pincode,
    lat: row.lat,
    lng: row.lng,
    deliveryInstructions: row.delivery_instructions,
    recipientName: row.recipient_name,
    recipientPhone: row.recipient_phone,
    isDefault: row.is_default,
  };
}

@Injectable()
export class CustomerService {
  constructor(private readonly db: Db) {}

  private async ensureProfile(client: PoolClient, userId: string): Promise<void> {
    await client.query(
      "INSERT INTO customer_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
      [userId],
    );
  }

  async profile(userId: string) {
    await this.db.query(
      "INSERT INTO customer_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
      [userId],
    );
    const row = await this.db.one<{ display_name: string | null; has_photo: boolean }>(
      `SELECT display_name, (photo_data IS NOT NULL) AS has_photo
       FROM customer_profiles WHERE user_id = $1`,
      [userId],
    );
    return { displayName: row?.display_name ?? "", hasPhoto: row?.has_photo ?? false };
  }

  async updateProfile(userId: string, rawName: string) {
    const displayName = rawName.trim();
    if (!displayName || displayName.length > 80) {
      throw AppError.badRequest("invalid_display_name", "Name must be between 1 and 80 characters");
    }
    await this.db.tx(async (client) => {
      await this.ensureProfile(client, userId);
      await client.query(
        "UPDATE customer_profiles SET display_name = $2 WHERE user_id = $1",
        [userId, displayName],
      );
    });
    return this.profile(userId);
  }

  async savePhoto(userId: string, bytes: Buffer, mime: string) {
    await this.db.tx(async (client) => {
      await this.ensureProfile(client, userId);
      await client.query(
        "UPDATE customer_profiles SET photo_data = $2, photo_mime = $3 WHERE user_id = $1",
        [userId, bytes, mime],
      );
    });
    return this.profile(userId);
  }

  async deletePhoto(userId: string) {
    await this.db.query(
      "UPDATE customer_profiles SET photo_data = NULL, photo_mime = NULL WHERE user_id = $1",
      [userId],
    );
    return this.profile(userId);
  }

  async photo(userId: string): Promise<{ bytes: Buffer; mime: string }> {
    const row = await this.db.one<{ photo_data: Buffer; photo_mime: string }>(
      "SELECT photo_data, photo_mime FROM customer_profiles WHERE user_id = $1 AND photo_data IS NOT NULL",
      [userId],
    );
    if (!row) throw AppError.notFound("photo_not_found", "Profile photo not found");
    return { bytes: row.photo_data, mime: row.photo_mime };
  }

  async listAddresses(userId: string) {
    const rows = await this.db.query<AddressRow>(
      "SELECT * FROM addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at, id",
      [userId],
    );
    return rows.map(presentAddress);
  }

  private normalizePhone(input: string): string {
    const digits = input.replace(/\D/g, "");
    const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (!/^[6-9]\d{9}$/.test(local)) {
      throw AppError.badRequest("invalid_recipient_phone", "Enter a valid 10-digit Indian mobile number");
    }
    return `+91${local}`;
  }

  private requiredText(value: unknown, field: string, max: number): string {
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
      throw AppError.badRequest("invalid_address", `${field} is required and must be at most ${max} characters`);
    }
    return value.trim();
  }

  private optionalText(value: unknown, max: number): string | null {
    if (value === undefined || value === null || value === "") return null;
    if (typeof value !== "string" || value.trim().length > max) {
      throw AppError.badRequest("invalid_address", `An optional address field exceeds ${max} characters`);
    }
    return value.trim() || null;
  }

  private normalizeAddress(input: AddressInput, existing?: AddressRow): NormalizedAddress {
    const label = this.requiredText(input.label !== undefined ? input.label : existing?.label, "Label", 30);
    const line1 = this.requiredText(input.line1 !== undefined ? input.line1 : existing?.line1, "Address line 1", 200);
    const city = this.requiredText(input.city !== undefined ? input.city : existing?.city ?? "Chennai", "City", 100);
    const pincode = this.requiredText(input.pincode !== undefined ? input.pincode : existing?.pincode, "Pincode", 6);
    if (!/^\d{6}$/.test(pincode)) throw AppError.badRequest("invalid_pincode", "Enter a valid six-digit pincode");
    const lat = Number(input.lat !== undefined ? input.lat : existing?.lat);
    const lng = Number(input.lng !== undefined ? input.lng : existing?.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw AppError.badRequest("invalid_address_pin", "Choose a valid map pin");
    }

    const recipientName = this.optionalText(
      input.recipientName !== undefined ? input.recipientName : existing?.recipient_name,
      80,
    );
    const rawRecipientPhone = input.recipientPhone !== undefined
      ? input.recipientPhone
      : existing?.recipient_phone;
    const recipientPhone = rawRecipientPhone ? this.normalizePhone(rawRecipientPhone) : null;
    if ((recipientName && !recipientPhone) || (!recipientName && recipientPhone)) {
      throw AppError.badRequest("recipient_incomplete", "Provide both recipient name and mobile number");
    }

    return {
      label,
      line1,
      line2: this.optionalText(input.line2 !== undefined ? input.line2 : existing?.line2, 200),
      area: this.optionalText(input.area !== undefined ? input.area : existing?.area, 100),
      city,
      pincode,
      lat,
      lng,
      deliveryInstructions: this.optionalText(
        input.deliveryInstructions !== undefined
          ? input.deliveryInstructions
          : existing?.delivery_instructions,
        300,
      ),
      recipientName,
      recipientPhone,
      isDefault: input.isDefault ?? existing?.is_default ?? false,
    };
  }

  private async lockAddressBook(client: PoolClient, userId: string): Promise<void> {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);
  }

  async createAddress(userId: string, input: AddressInput) {
    try {
      return await this.db.tx(async (client) => {
        await this.lockAddressBook(client, userId);
        const countResult = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM addresses WHERE customer_id = $1",
          [userId],
        );
        const count = Number(countResult.rows[0]?.count ?? 0);
        if (count >= 4) {
          throw AppError.conflict("address_limit", "You can save at most four addresses");
        }
        const normalized = this.normalizeAddress(input);
        normalized.isDefault = count === 0 || normalized.isDefault;
        if (normalized.isDefault) {
          await client.query("UPDATE addresses SET is_default = false WHERE customer_id = $1", [userId]);
        }
        const inserted = await client.query<AddressRow>(
          `INSERT INTO addresses
             (customer_id, label, line1, line2, area, city, pincode, lat, lng,
              delivery_instructions, recipient_name, recipient_phone, is_default)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
          [
            userId, normalized.label, normalized.line1, normalized.line2, normalized.area,
            normalized.city, normalized.pincode, normalized.lat, normalized.lng,
            normalized.deliveryInstructions, normalized.recipientName, normalized.recipientPhone,
            normalized.isDefault,
          ],
        );
        return presentAddress(inserted.rows[0]!);
      });
    } catch (error) {
      if ((error as { code?: string }).code === "23514") {
        throw AppError.conflict("address_limit", "You can save at most four addresses");
      }
      throw error;
    }
  }

  async updateAddress(userId: string, addressId: string, input: AddressInput) {
    return this.db.tx(async (client) => {
      await this.lockAddressBook(client, userId);
      const current = await client.query<AddressRow>(
        "SELECT * FROM addresses WHERE id = $1 AND customer_id = $2 FOR UPDATE",
        [addressId, userId],
      );
      const existing = current.rows[0];
      if (!existing) throw AppError.notFound("address_not_found", "Saved address not found");
      const normalized = this.normalizeAddress(input, existing);
      if (normalized.isDefault) {
        await client.query("UPDATE addresses SET is_default = false WHERE customer_id = $1 AND id <> $2", [userId, addressId]);
      }
      const updated = await client.query<AddressRow>(
        `UPDATE addresses SET label = $3, line1 = $4, line2 = $5, area = $6, city = $7,
           pincode = $8, lat = $9, lng = $10, delivery_instructions = $11,
           recipient_name = $12, recipient_phone = $13, is_default = $14
         WHERE id = $1 AND customer_id = $2 RETURNING *`,
        [
          addressId, userId, normalized.label, normalized.line1, normalized.line2,
          normalized.area, normalized.city, normalized.pincode, normalized.lat, normalized.lng,
          normalized.deliveryInstructions, normalized.recipientName, normalized.recipientPhone,
          normalized.isDefault,
        ],
      );
      return presentAddress(updated.rows[0]!);
    });
  }

  async deleteAddress(userId: string, addressId: string) {
    return this.db.tx(async (client) => {
      await this.lockAddressBook(client, userId);
      const deleted = await client.query<{ is_default: boolean }>(
        "DELETE FROM addresses WHERE id = $1 AND customer_id = $2 RETURNING is_default",
        [addressId, userId],
      );
      if (deleted.rowCount === 0) throw AppError.notFound("address_not_found", "Saved address not found");
      if (deleted.rows[0]?.is_default) {
        await client.query(
          `UPDATE addresses SET is_default = true WHERE id = (
             SELECT id FROM addresses WHERE customer_id = $1 ORDER BY created_at, id LIMIT 1
           )`,
          [userId],
        );
      }
      return { ok: true as const };
    });
  }
}
