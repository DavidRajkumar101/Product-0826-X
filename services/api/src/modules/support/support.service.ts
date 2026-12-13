import { Injectable } from "@nestjs/common";
import type { Role } from "@nego/domain";
import type { PoolClient, QueryResultRow } from "pg";
import { AppError } from "../../common/errors";
import { Db } from "../../db/db.service";
import { RealtimeGateway } from "../../common/realtime.gateway";

export interface TicketRow {
  id: string;
  user_id: string;
  role: string;
  subject: string;
  status: string;
  last_message_at: Date;
  created_at: Date;
  updated_at: Date;
}

export interface MessageRow {
  id: string;
  ticket_id: string;
  sender_id: string;
  sender_role: string;
  body: string;
  created_at: Date;
}

const TICKET_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;

async function one<T extends QueryResultRow>(client: PoolClient, sql: string, params: unknown[]): Promise<T | undefined> {
  const result = await client.query<T>(sql, params);
  return result.rows[0];
}

@Injectable()
export class SupportService {
  constructor(
    private readonly db: Db,
    private readonly realtime: RealtimeGateway,
  ) {}

  async createTicket(actor: { id: string; role: Role }, input: { subject: string; message: string }) {
    const subject = input.subject?.trim();
    const body = input.message?.trim();
    if (!subject || subject.length > 200) throw AppError.badRequest("invalid_subject", "subject is required (max 200 chars)");
    if (!body || body.length > 4000) throw AppError.badRequest("invalid_message", "message is required (max 4000 chars)");
    return this.db.tx(async (client) => {
      const ticket = await one<TicketRow>(
        client,
        `INSERT INTO support_tickets (user_id, role, subject) VALUES ($1, $2, $3) RETURNING *`,
        [actor.id, actor.role, subject],
      );
      if (!ticket) throw AppError.internal("ticket_create_failed", "Ticket could not be created");
      const message = await one<MessageRow>(
        client,
        `INSERT INTO support_messages (ticket_id, sender_id, sender_role, body) VALUES ($1, $2, $3, $4) RETURNING *`,
        [ticket.id, actor.id, actor.role, body],
      );
      return { ticket: this.presentTicket(ticket), message: message ? this.presentMessage(message) : null };
    }).then((result) => {
      this.realtime.emitToRole("ADMIN", "support.ticket.created", {
        ticketId: result.ticket.id,
        userId: actor.id,
        role: actor.role,
        subject: result.ticket.subject,
      });
      return result;
    });
  }

  /** A user sees only their own tickets; admins see everything via inbox(). */
  async myTickets(actor: { id: string; role: Role }) {
    const rows = await this.db.query<TicketRow & { unread: string }>(
      `SELECT t.*,
              (SELECT count(*) FROM support_messages m
                WHERE m.ticket_id = t.id AND m.sender_role = 'ADMIN')::text AS unread
         FROM support_tickets t
        WHERE t.user_id = $1
        ORDER BY t.last_message_at DESC
        LIMIT 100`,
      [actor.id],
    );
    return rows.map((row) => ({ ...this.presentTicket(row), unread: Number(row.unread) }));
  }

  async inbox(actor: { id: string; role: Role }, status?: string) {
    if (actor.role !== "ADMIN") throw AppError.forbidden("admin_required", "Only admins see the support inbox");
    if (status && !(TICKET_STATUSES as readonly string[]).includes(status)) {
      throw AppError.badRequest("invalid_status", `status must be one of ${TICKET_STATUSES.join(", ")}`);
    }
    const rows = await this.db.query<
      TicketRow & { display_name: string | null; unread: string; last_body: string | null }
    >(
      `SELECT t.*,
              COALESCE(cp.display_name, rp.display_name, 'User') AS display_name,
              (SELECT count(*) FROM support_messages m
                WHERE m.ticket_id = t.id AND m.sender_id = t.user_id)::text AS unread,
              (SELECT m.body FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_body
         FROM support_tickets t
         LEFT JOIN customer_profiles cp ON cp.user_id = t.user_id
         LEFT JOIN rider_profiles rp ON rp.user_id = t.user_id
        ${status ? "WHERE t.status = $1" : ""}
        ORDER BY t.last_message_at DESC
        LIMIT 200`,
      status ? [status] : [],
    );
    return rows.map((row) => ({
      ...this.presentTicket(row),
      displayName: row.display_name,
      unread: Number(row.unread),
      lastMessage: row.last_body,
    }));
  }

  private async loadTicket(ticketId: string, actor: { id: string; role: Role }): Promise<TicketRow> {
    const ticket = await this.db.one<TicketRow>("SELECT * FROM support_tickets WHERE id = $1", [ticketId]);
    if (!ticket) throw AppError.notFound("ticket_not_found", "Ticket not found");
    if (actor.role !== "ADMIN" && ticket.user_id !== actor.id) {
      throw AppError.forbidden("ticket_not_yours", "You cannot view this ticket");
    }
    return ticket;
  }

  async ticketWithMessages(ticketId: string, actor: { id: string; role: Role }) {
    const ticket = await this.loadTicket(ticketId, actor);
    const messages = await this.db.query<MessageRow>(
      "SELECT * FROM support_messages WHERE ticket_id = $1 ORDER BY created_at ASC",
      [ticketId],
    );
    return { ticket: this.presentTicket(ticket), messages: messages.map((row) => this.presentMessage(row)) };
  }

  async postMessage(ticketId: string, actor: { id: string; role: Role }, body: string) {
    const text = body?.trim();
    if (!text || text.length > 4000) throw AppError.badRequest("invalid_message", "message is required (max 4000 chars)");
    const ticket = await this.loadTicket(ticketId, actor);
    if (actor.role !== "ADMIN" && ticket.status === "CLOSED") {
      throw AppError.conflict("ticket_closed", "This ticket is closed");
    }
    const message = await this.db.one<MessageRow>(
      `INSERT INTO support_messages (ticket_id, sender_id, sender_role, body)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [ticketId, actor.id, actor.role, text],
    );
    await this.db.query(
      "UPDATE support_tickets SET last_message_at = now(), updated_at = now() WHERE id = $1",
      [ticketId],
    );
    if (!message) throw AppError.internal("message_save_failed", "Message could not be saved");
    const payload = { ticketId, message: this.presentMessage(message) };
    // Notify the other side: the ticket owner, or all admins for user messages.
    if (actor.role === "ADMIN") {
      this.realtime.emitToUser(ticket.user_id, "support.message.created", payload);
    } else {
      this.realtime.emitToRole("ADMIN", "support.message.created", payload);
    }
    return this.presentMessage(message);
  }

  async setStatus(ticketId: string, actor: { id: string; role: Role }, status: string) {
    if (!(TICKET_STATUSES as readonly string[]).includes(status)) {
      throw AppError.badRequest("invalid_status", `status must be one of ${TICKET_STATUSES.join(", ")}`);
    }
    const ticket = await this.loadTicket(ticketId, actor);
    if (actor.role !== "ADMIN" && !(ticket.user_id === actor.id && status === "CLOSED")) {
      throw AppError.forbidden("admin_required", "Only admins change ticket status (owners may close their own ticket)");
    }
    const updated = await this.db.one<TicketRow>(
      "UPDATE support_tickets SET status = $2, updated_at = now() WHERE id = $1 RETURNING *",
      [ticketId, status],
    );
    if (!updated) throw AppError.internal("ticket_update_failed", "Ticket could not be updated");
    this.realtime.emitToUser(ticket.user_id, "support.ticket.updated", {
      ticketId: updated.id,
      status: updated.status,
    });
    return this.presentTicket(updated);
  }

  private presentTicket(row: TicketRow) {
    return {
      id: row.id,
      userId: row.user_id,
      role: row.role,
      subject: row.subject,
      status: row.status,
      lastMessageAt: row.last_message_at.toISOString(),
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  private presentMessage(row: MessageRow) {
    return {
      id: row.id,
      ticketId: row.ticket_id,
      senderId: row.sender_id,
      senderRole: row.sender_role,
      body: row.body,
      createdAt: row.created_at.toISOString(),
    };
  }
}
