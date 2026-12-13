import { Injectable } from "@nestjs/common";
import type { AuthUser } from "../../common/auth";
import { AppError } from "../../common/errors";
import { RealtimeGateway } from "../../common/realtime.gateway";
import { Db } from "../../db/db.service";
import {
  MAX_VOICE_BYTES,
  MAX_VOICE_DURATION_MS,
  normalizeVoiceMime,
  type UploadedVoiceFile,
  type VoiceMime,
} from "./audio";

interface OrderAccessRow {
  id: string;
  customer_id: string;
  rider_id: string | null;
}

interface OrderAccess {
  orderId: string;
  customerId: string;
  riderId: string | null;
  senderRole: "CUSTOMER" | "RIDER" | null;
}

interface MessageRow {
  id: string;
  order_id: string;
  sender_id: string;
  sender_role: "CUSTOMER" | "RIDER";
  kind: "TEXT" | "VOICE" | "LOCATION";
  body: string | null;
  location_lat: number | null;
  location_lng: number | null;
  location_accuracy_m: number | null;
  location_source: "GPS" | "GOOGLE_MAPS" | "MANUAL" | null;
  location_map_url: string | null;
  audio_mime: VoiceMime | null;
  audio_duration_ms: number | null;
  read_by_customer_at: Date | null;
  read_by_rider_at: Date | null;
  created_at: Date;
}

export interface OrderMessageDto {
  id: string;
  orderId: string;
  senderId: string;
  senderRole: "CUSTOMER" | "RIDER";
  kind: "TEXT" | "VOICE" | "LOCATION";
  body: string | null;
  location: {
    lat: number;
    lng: number;
    label: string | null;
    accuracyM: number | null;
    source: "GPS" | "GOOGLE_MAPS" | "MANUAL";
    googleMapsUrl: string;
  } | null;
  audioUrl: string | null;
  audioMime: VoiceMime | null;
  audioDurationMs: number | null;
  readByCustomerAt: string | null;
  readByRiderAt: string | null;
  createdAt: string;
}

const MESSAGE_COLUMNS = `
  id, order_id, sender_id, sender_role, kind, body,
  location_lat, location_lng, location_accuracy_m, location_source, location_map_url,
  audio_mime, audio_duration_ms, read_by_customer_at, read_by_rider_at, created_at
`;

@Injectable()
export class ChatService {
  constructor(
    private readonly db: Db,
    private readonly realtime: RealtimeGateway,
  ) {}

  async assertOrderAccess(
    orderId: string,
    actor: AuthUser,
    operation: "read" | "send",
  ): Promise<OrderAccess> {
    const order = await this.db.one<OrderAccessRow>(
      `SELECT o.id, o.customer_id, j.rider_id
         FROM orders o
         LEFT JOIN delivery_jobs j ON j.order_id = o.id
        WHERE o.id = $1`,
      [orderId],
    );
    if (!order) throw AppError.notFound("order_not_found", "Order not found");

    const senderRole =
      actor.role === "CUSTOMER" && actor.id === order.customer_id
        ? "CUSTOMER"
        : actor.role === "RIDER" && actor.id === order.rider_id
          ? "RIDER"
          : null;
    const allowed = operation === "read" && actor.role === "ADMIN" ? true : Boolean(senderRole);
    if (!allowed) {
      throw AppError.forbidden(
        operation === "send" ? "order_chat_send_forbidden" : "order_chat_read_forbidden",
        operation === "send"
          ? "Only the order customer or assigned rider can send messages"
          : "You cannot read messages for this order",
      );
    }

    return {
      orderId: order.id,
      customerId: order.customer_id,
      riderId: order.rider_id,
      senderRole,
    };
  }

  async listMessages(orderId: string, actor: AuthUser, limit: number, before?: string) {
    await this.assertOrderAccess(orderId, actor, "read");

    let rows: MessageRow[];
    if (before) {
      const pivot = await this.db.one(
        "SELECT id FROM order_messages WHERE id = $1 AND order_id = $2",
        [before, orderId],
      );
      if (!pivot) {
        throw AppError.badRequest(
          "invalid_message_cursor",
          "before must identify a message in this order",
        );
      }
      rows = await this.db.query<MessageRow>(
        `SELECT ${MESSAGE_COLUMNS}
           FROM order_messages
          WHERE order_id = $1
            AND (created_at, id) < (
              SELECT created_at, id FROM order_messages
               WHERE id = $2 AND order_id = $1
            )
          ORDER BY created_at DESC, id DESC
          LIMIT $3`,
        [orderId, before, limit + 1],
      );
    } else {
      rows = await this.db.query<MessageRow>(
        `SELECT ${MESSAGE_COLUMNS}
           FROM order_messages
          WHERE order_id = $1
          ORDER BY created_at DESC, id DESC
          LIMIT $2`,
        [orderId, limit + 1],
      );
    }

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit).reverse();
    return {
      messages: page.map((row) => this.presentMessage(row)),
      nextBefore: hasMore ? (page[0]?.id ?? null) : null,
    };
  }

  async sendText(orderId: string, actor: AuthUser, input: string): Promise<OrderMessageDto> {
    const access = await this.assertOrderAccess(orderId, actor, "send");
    const body = typeof input === "string" ? input.trim() : "";
    if (body.length < 1 || body.length > 1000) {
      throw AppError.badRequest("invalid_message_body", "body must contain 1 to 1000 characters");
    }

    const row = await this.db.one<MessageRow>(
      `INSERT INTO order_messages (order_id, sender_id, sender_role, kind, body)
       VALUES ($1, $2, $3, 'TEXT', $4)
       RETURNING ${MESSAGE_COLUMNS}`,
      [orderId, actor.id, access.senderRole, body],
    );
    if (!row) throw AppError.internal("message_create_failed", "Message could not be created");
    return this.publish(row, access);
  }

  async sendLocation(
    orderId: string,
    actor: AuthUser,
    input: { lat: number; lng: number; label?: string; source: "GPS" | "GOOGLE_MAPS" | "MANUAL"; accuracyM?: number },
  ): Promise<OrderMessageDto> {
    const access = await this.assertOrderAccess(orderId, actor, "send");
    if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng) || Math.abs(input.lat) > 90 || Math.abs(input.lng) > 180) {
      throw AppError.badRequest("invalid_location_coordinates", "Choose a valid map pin");
    }
    if (input.accuracyM !== undefined && (!Number.isFinite(input.accuracyM) || input.accuracyM < 0 || input.accuracyM > 10000)) {
      throw AppError.badRequest("invalid_location_accuracy", "GPS accuracy must be between 0 and 10000 metres");
    }
    if (!["GPS", "GOOGLE_MAPS", "MANUAL"].includes(input.source)) {
      throw AppError.badRequest("invalid_location_source", "Location source must be GPS, GOOGLE_MAPS or MANUAL");
    }
    const label = input.label?.trim().slice(0, 200) || null;
    const query = `${input.lat.toFixed(6)},${input.lng.toFixed(6)}`;
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
    const row = await this.db.one<MessageRow>(
      `INSERT INTO order_messages
        (order_id, sender_id, sender_role, kind, body, location_lat, location_lng,
         location_accuracy_m, location_source, location_map_url)
       VALUES ($1,$2,$3,'LOCATION',$4,$5,$6,$7,$8,$9)
       RETURNING ${MESSAGE_COLUMNS}`,
      [
        orderId, actor.id, access.senderRole, label, input.lat, input.lng,
        input.accuracyM ?? null, input.source, mapUrl,
      ],
    );
    if (!row) throw AppError.internal("message_create_failed", "Location could not be created");
    return this.publish(row, access);
  }

  async sendVoice(
    orderId: string,
    actor: AuthUser,
    file: UploadedVoiceFile | undefined,
    durationMs: number,
  ): Promise<OrderMessageDto> {
    const access = await this.assertOrderAccess(orderId, actor, "send");
    if (!file?.buffer || file.buffer.length === 0) {
      throw AppError.badRequest("voice_required", "An audio file is required");
    }
    if (file.buffer.length > MAX_VOICE_BYTES) {
      throw new AppError("voice_too_large", "Voice messages must be at most 2 MiB", 413, {
        maxBytes: MAX_VOICE_BYTES,
      });
    }
    const mime = normalizeVoiceMime(file.mimetype);
    if (!mime) {
      throw AppError.badRequest(
        "unsupported_audio_mime",
        "Audio must be WebM, Ogg, MP4, or MPEG audio",
      );
    }
    if (!Number.isInteger(durationMs) || durationMs < 1 || durationMs > MAX_VOICE_DURATION_MS) {
      throw AppError.badRequest(
        "invalid_voice_duration",
        "durationMs must be an integer from 1 to 60000",
      );
    }

    const row = await this.db.one<MessageRow>(
      `INSERT INTO order_messages
         (order_id, sender_id, sender_role, kind, audio, audio_mime, audio_duration_ms)
       VALUES ($1, $2, $3, 'VOICE', $4, $5, $6)
       RETURNING ${MESSAGE_COLUMNS}`,
      [orderId, actor.id, access.senderRole, file.buffer, mime, durationMs],
    );
    if (!row) throw AppError.internal("message_create_failed", "Message could not be created");
    return this.publish(row, access);
  }

  async voiceAudio(orderId: string, messageId: string, actor: AuthUser) {
    await this.assertOrderAccess(orderId, actor, "read");
    const message = await this.db.one<{
      kind: "TEXT" | "VOICE";
      audio: Buffer | null;
      audio_mime: VoiceMime | null;
    }>(
      `SELECT kind, audio, audio_mime
         FROM order_messages
        WHERE id = $1 AND order_id = $2`,
      [messageId, orderId],
    );
    if (!message) throw AppError.notFound("message_not_found", "Message not found");
    if (message.kind !== "VOICE" || !message.audio || !message.audio_mime) {
      throw AppError.notFound("voice_audio_not_found", "This message has no voice audio");
    }
    return { bytes: message.audio, mime: message.audio_mime };
  }

  private publish(row: MessageRow, access: OrderAccess): OrderMessageDto {
    const message = this.presentMessage(row);
    const payload = { orderId: access.orderId, message };
    this.db.afterCommit(() => {
      this.realtime.emitToCustomer(access.customerId, "order.message.created", payload);
      if (access.riderId) {
        this.realtime.emitToRider(access.riderId, "order.message.created", payload);
      }
    });
    return message;
  }

  private presentMessage(row: MessageRow): OrderMessageDto {
    const isVoice = row.kind === "VOICE";
    return {
      id: row.id,
      orderId: row.order_id,
      senderId: row.sender_id,
      senderRole: row.sender_role,
      kind: row.kind,
      body: row.body,
      location: row.kind === "LOCATION" && row.location_lat !== null && row.location_lng !== null &&
        row.location_source && row.location_map_url
        ? {
            lat: row.location_lat,
            lng: row.location_lng,
            label: row.body,
            accuracyM: row.location_accuracy_m,
            source: row.location_source,
            googleMapsUrl: row.location_map_url,
          }
        : null,
      audioUrl: isVoice
        ? `/api/v1/orders/${row.order_id}/messages/${row.id}/audio`
        : null,
      audioMime: isVoice ? row.audio_mime : null,
      audioDurationMs: isVoice ? row.audio_duration_ms : null,
      readByCustomerAt: row.read_by_customer_at?.toISOString() ?? null,
      readByRiderAt: row.read_by_rider_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    };
  }
}
