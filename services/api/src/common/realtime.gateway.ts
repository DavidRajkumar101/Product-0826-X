import { Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { Db } from "../db/db.service";
import type { Role } from "./auth";

interface SocketAuth {
  sub?: string;
  id?: string;
  phone?: string;
  role?: Role;
  typ?: string;
}

/** CORS for the socket gateway mirrors the HTTP API: CORS_ORIGINS allowlist. */
function socketCors(): { origin: boolean | string[] | ((origin: string, cb: (err: Error | null, ok?: boolean) => void) => void); credentials: boolean } {
  const raw = process.env.CORS_ORIGINS ?? "";
  const allow = raw.split(",").map((entry) => entry.trim()).filter(Boolean);
  if (allow.length > 0) {
    return {
      origin: (origin, callback) => {
        if (!origin || allow.includes(origin)) callback(null, true);
        else callback(new Error(`origin ${origin} not allowed`), false);
      },
      credentials: true,
    };
  }
  return { origin: true, credentials: true };
}

/**
 * Realtime is notification-only. Clients use events as a hint to refetch;
 * state is always recoverable over HTTP.
 */
@WebSocketGateway({ namespace: "/rt", cors: socketCors() })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly db: Db,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const token =
      (client.handshake.auth?.token as string | undefined) ??
      (typeof client.handshake.query.token === "string" ? client.handshake.query.token : undefined);
    if (!token) {
      client.disconnect(true);
      return;
    }
    try {
      const payload = await this.jwt.verifyAsync<SocketAuth>(token);
      const userId = payload.sub ?? payload.id;
      const role = payload.role;
      // Access tokens only — a leaked refresh token must not open a socket.
      if (payload.typ !== "access" || !userId || !role) {
        client.disconnect(true);
        return;
      }
      await client.join(`user:${userId}`);
      await client.join(`role:${role}`);

      if (role === "CUSTOMER") await client.join(`customer:${userId}`);
      if (role === "RIDER") {
        await client.join(`rider:${userId}`);
        const rider = await this.db.one<{ kyc_status: string; is_online: boolean }>(
          "SELECT kyc_status, is_online FROM rider_profiles WHERE user_id = $1",
          [userId],
        );
        if (rider?.kyc_status === "APPROVED" && rider.is_online) {
          await client.join("riders:eligible");
        }
      }
      if (role === "MERCHANT") {
        const shops = await this.db.query<{ id: string }>(
          "SELECT id FROM shops WHERE owner_user_id = $1",
          [userId],
        );
        for (const shop of shops) await client.join(`shop:${shop.id}`);
      }
    } catch (error) {
      this.logger.warn(`socket auth failed: ${(error as Error).message}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(): void {
    // Rooms are cleaned up by Socket.IO.
  }

  emitToCustomer(customerId: string, event: string, payload: unknown): void {
    this.server?.to(`customer:${customerId}`).emit(event, payload);
  }

  emitToShop(shopId: string, event: string, payload: unknown): void {
    this.server?.to(`shop:${shopId}`).emit(event, payload);
    // The owner's personal room also receives it, so a merchant with several
    // shops does not need one socket per shop.
    void this.db
      .one<{ owner_user_id: string }>("SELECT owner_user_id FROM shops WHERE id = $1", [shopId])
      .then((row) => {
        if (row) this.server?.to(`user:${row.owner_user_id}`).emit(event, payload);
      })
      .catch(() => undefined);
  }

  emitToRider(riderId: string, event: string, payload: unknown): void {
    this.server?.to(`rider:${riderId}`).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToAdmins(event: string, payload: unknown): void {
    this.server?.to("role:ADMIN").emit(event, payload);
  }

  emitToRole(role: Role, event: string, payload: unknown): void {
    this.server?.to(`role:${role}`).emit(event, payload);
  }

  /** Move rider sockets when availability or admin approval changes. */
  setRiderEligibility(riderId: string, eligible: boolean): void {
    if (!this.server) return;
    void this.server.in(`rider:${riderId}`).fetchSockets().then((sockets) => {
      for (const socket of sockets) {
        if (eligible) void socket.join("riders:eligible");
        else void socket.leave("riders:eligible");
      }
    }).catch(() => undefined);
  }

  emitToEligibleRiders(event: string, payload: unknown): void {
    this.server?.to("riders:eligible").emit(event, payload);
  }

  /** Test helper: how many sockets are currently in a room. */
  async roomSize(room: string): Promise<number> {
    return this.server?.in(room).fetchSockets().then((sockets) => sockets.length) ?? 0;
  }
}
