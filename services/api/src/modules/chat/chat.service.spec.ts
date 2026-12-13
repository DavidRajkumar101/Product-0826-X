import assert from "node:assert/strict";
import { test } from "vitest";
import type { AuthUser, Role } from "../../common/auth";
import { AppError } from "../../common/errors";
import type { RealtimeGateway } from "../../common/realtime.gateway";
import type { Db } from "../../db/db.service";
import { MAX_VOICE_BYTES, normalizeVoiceMime } from "./audio";
import { ChatService } from "./chat.service";

const ORDER = {
  id: "order-1",
  customer_id: "customer-1",
  rider_id: "rider-1",
};

function actor(id: string, role: Role): AuthUser {
  return { id, role, phone: "+10000000000" };
}

function message(overrides: Record<string, unknown> = {}) {
  return {
    id: "message-1",
    order_id: ORDER.id,
    sender_id: ORDER.customer_id,
    sender_role: "CUSTOMER",
    kind: "TEXT",
    body: "hello",
    audio_mime: null,
    audio_duration_ms: null,
    read_by_customer_at: null,
    read_by_rider_at: null,
    created_at: new Date("2026-12-12T10:00:00.000Z"),
    ...overrides,
  };
}

function harness(
  one: (sql: string, params: unknown[]) => Promise<unknown>,
  query: (sql: string, params: unknown[]) => Promise<unknown[]> = async () => {
    throw new Error("Unexpected query");
  },
) {
  const events: Array<{ target: string; id: string; event: string; payload: unknown }> = [];
  const db = { one, query, afterCommit: (fn: () => void) => fn() } as unknown as Db;
  const realtime = {
    emitToCustomer: (id: string, event: string, payload: unknown) => {
      events.push({ target: "customer", id, event, payload });
    },
    emitToRider: (id: string, event: string, payload: unknown) => {
      events.push({ target: "rider", id, event, payload });
    },
  } as unknown as RealtimeGateway;
  return { chat: new ChatService(db, realtime), events };
}

test("voice MIME normalization accepts codec parameters and safe aliases only", () => {
  assert.equal(normalizeVoiceMime("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(normalizeVoiceMime(" AUDIO/OGG; codecs=opus "), "audio/ogg");
  assert.equal(normalizeVoiceMime("audio/x-m4a"), "audio/mp4");
  assert.equal(normalizeVoiceMime("audio/mp3"), "audio/mpeg");
  assert.equal(normalizeVoiceMime("video/webm"), null);
  assert.equal(normalizeVoiceMime("application/octet-stream"), null);
  assert.equal(normalizeVoiceMime(undefined), null);
});

test("text messages are trimmed, use the server-derived role, and emit to both participants", async () => {
  let insertParams: unknown[] = [];
  const { chat, events } = harness(async (sql, params) => {
    if (sql.includes("FROM orders")) return ORDER;
    if (sql.includes("INSERT INTO order_messages")) {
      insertParams = params;
      return message({ body: params[3] });
    }
    throw new Error("Unexpected query");
  });

  const result = await chat.sendText(ORDER.id, actor(ORDER.customer_id, "CUSTOMER"), "  hello  ");

  assert.equal(result.body, "hello");
  assert.equal(result.senderRole, "CUSTOMER");
  assert.deepEqual(insertParams, [ORDER.id, ORDER.customer_id, "CUSTOMER", "hello"]);
  assert.deepEqual(
    events.map(({ target, id, event }) => ({ target, id, event })),
    [
      { target: "customer", id: ORDER.customer_id, event: "order.message.created" },
      { target: "rider", id: ORDER.rider_id, event: "order.message.created" },
    ],
  );
});

test("an unassigned rider and an admin cannot send", async () => {
  const { chat } = harness(async () => ORDER);
  await assert.rejects(
    chat.sendText(ORDER.id, actor("another-rider", "RIDER"), "hello"),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.status, 403);
      assert.equal(error.code, "order_chat_send_forbidden");
      return true;
    },
  );
  await assert.rejects(chat.sendText(ORDER.id, actor("admin-1", "ADMIN"), "hello"));
});

test("admin can list, and list DTOs never include audio bytes", async () => {
  const { chat } = harness(
    async () => ORDER,
    async () => [
      message({
        kind: "VOICE",
        body: null,
        audio_mime: "audio/webm",
        audio_duration_ms: 1200,
        audio: Buffer.from("private audio"),
      }),
    ],
  );

  const result = await chat.listMessages(ORDER.id, actor("admin-1", "ADMIN"), 50);
  assert.equal(result.messages.length, 1);
  assert.equal(result.nextBefore, null);
  assert.equal(result.messages[0]?.audioUrl, "/api/v1/orders/order-1/messages/message-1/audio");
  assert.equal("audio" in result.messages[0]!, false);
  assert.equal("audioBase64" in result.messages[0]!, false);
  assert.equal(JSON.stringify(result).includes("private audio"), false);
});

test("voice sends enforce byte, MIME, and duration bounds before insert", async () => {
  let inserts = 0;
  const { chat } = harness(async (sql) => {
    if (sql.includes("INSERT INTO order_messages")) inserts += 1;
    return ORDER;
  });
  const customer = actor(ORDER.customer_id, "CUSTOMER");
  const valid = { buffer: Buffer.from([1, 2, 3]), mimetype: "audio/webm" };

  await assert.rejects(chat.sendVoice(ORDER.id, customer, { ...valid, buffer: Buffer.alloc(0) }, 1000));
  await assert.rejects(
    chat.sendVoice(ORDER.id, customer, { ...valid, buffer: Buffer.alloc(MAX_VOICE_BYTES + 1) }, 1000),
    (error: unknown) => error instanceof AppError && error.status === 413,
  );
  await assert.rejects(
    chat.sendVoice(ORDER.id, customer, { ...valid, mimetype: "video/webm" }, 1000),
  );
  for (const durationMs of [0, 60_001, 1.5]) {
    await assert.rejects(chat.sendVoice(ORDER.id, customer, valid, durationMs));
  }
  assert.equal(inserts, 0);
});

test("voice DTO and realtime payload contain metadata and URL, never bytea or base64", async () => {
  const secret = Buffer.from("secret voice bytes");
  const { chat, events } = harness(async (sql) => {
    if (sql.includes("FROM orders")) return ORDER;
    return message({
      kind: "VOICE",
      body: null,
      audio_mime: "audio/ogg",
      audio_duration_ms: 2500,
      audio: secret,
    });
  });

  const result = await chat.sendVoice(
    ORDER.id,
    actor(ORDER.customer_id, "CUSTOMER"),
    { buffer: secret, mimetype: "audio/ogg;codecs=opus" },
    2500,
  );

  assert.equal(result.audioMime, "audio/ogg");
  assert.equal(result.audioDurationMs, 2500);
  assert.equal("audio" in result, false);
  assert.equal("audioBase64" in result, false);
  assert.equal(JSON.stringify(events).includes(secret.toString("base64")), false);
});
