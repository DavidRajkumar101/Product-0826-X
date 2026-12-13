import { Injectable } from "@nestjs/common";
import { canOpenIssue, canTransitionIssue, ISSUE_TYPES, type Role } from "@nego/domain";
import type { PoolClient, QueryResultRow } from "pg";
import { AppError } from "../../common/errors";
import { Db } from "../../db/db.service";
import { RealtimeGateway } from "../../common/realtime.gateway";
import { OrdersService } from "../orders/orders.service";

async function one<T extends QueryResultRow>(client: PoolClient, sql: string, params: unknown[]): Promise<T | undefined> {
  const result = await client.query<T>(sql, params);
  return result.rows[0];
}

export interface IssueRow {
  id: string;
  order_id: string;
  reporter_id: string;
  reporter_role: string;
  type: string;
  description: string;
  status: string;
  refund_paise: number;
  resolved_by: string | null;
  resolution_note: string | null;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class IssuesService {
  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Customer or rider of a delivered/cancelled order opens exactly one issue. */
  async open(orderId: string, actor: { id: string; role: Role }, input: { type: string; description: string }) {
    if (!ISSUE_TYPES.includes(input.type as (typeof ISSUE_TYPES)[number])) {
      throw AppError.badRequest("invalid_issue_type", `type must be one of ${ISSUE_TYPES.join(", ")}`);
    }
    const description = input.description?.trim();
    if (!description || description.length > 2000) {
      throw AppError.badRequest("invalid_description", "description is required (max 2000 chars)");
    }
    const detail = await this.orders.orderDetail(orderId, actor);
    if (actor.role === "MERCHANT" || actor.role === "ADMIN") {
      throw AppError.forbidden("reporter_role_not_allowed", "Only the customer or rider reports an issue");
    }
    const status = String(detail.status);
    if (!canOpenIssue(status)) {
      throw AppError.conflict("order_not_issuable", "Issues can be opened after delivery or cancellation", {
        status,
      });
    }
    const row = await this.db.one<IssueRow>(
      `INSERT INTO issues (order_id, reporter_id, reporter_role, type, description)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (order_id) DO NOTHING
       RETURNING *`,
      [orderId, actor.id, actor.role, input.type, description],
    );
    if (!row) {
      throw AppError.conflict("issue_exists", "This order already has an open issue");
    }
    this.realtime.emitToShop(String(detail.shop_id), "issue.created", { issueId: row.id, orderId });
    return this.present(row);
  }

  async forOrder(orderId: string, actor: { id: string; role: Role }) {
    const detail = await this.orders.orderDetail(orderId, actor); // participant check
    const row = await this.db.one<IssueRow>("SELECT * FROM issues WHERE order_id = $1", [orderId]);
    return row
      ? { orderId, issue: this.present(row) }
      : { orderId, issue: null, shopId: String(detail.shop_id) };
  }

  /** Shop owner or admin moves the issue forward; refunds are capped at the paid amount. */
  async resolve(
    issueId: string,
    actor: { id: string; role: Role },
    input: { status: string; refundPaise?: number; note?: string },
  ) {
    if (actor.role !== "ADMIN" && actor.role !== "MERCHANT") {
      throw AppError.forbidden("resolver_role_not_allowed", "Only the shop owner or an admin resolves issues");
    }
    return this.db.tx(async (client) => {
      const locked = await one<IssueRow>(
        client,
        "SELECT * FROM issues WHERE id = $1 FOR UPDATE",
        [issueId],
      );
      if (!locked) throw AppError.notFound("issue_not_found", "Issue not found");
      const order = await one<{
        id: string;
        shop_id: string;
        customer_id: string;
        owner_user_id: string;
        total_paise: number;
      }>(
        client,
        `SELECT o.id, o.shop_id, o.customer_id, s.owner_user_id, o.total_paise
           FROM orders o JOIN shops s ON s.id = o.shop_id WHERE o.id = $1 FOR UPDATE OF o`,
        [locked.order_id],
      );
      if (!order) throw AppError.notFound("order_not_found", "Order not found");
      if (actor.role === "MERCHANT" && order.owner_user_id !== actor.id) {
        throw AppError.forbidden("not_shop_owner", "Only the owner of this shop can resolve the issue");
      }
      if (!canTransitionIssue(locked.status, input.status)) {
        throw AppError.conflict("illegal_issue_transition", `${locked.status} -> ${input.status} is not allowed`);
      }

      let refundPaise = 0;
      if (input.status === "RESOLVED") {
        const payment = await one<{ amount_paise: number; refunded_paise: number }>(
          client,
          "SELECT amount_paise, refunded_paise FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1",
          [order.id],
        );
        const remaining = payment ? payment.amount_paise - payment.refunded_paise : 0;
        refundPaise = Math.min(Math.max(Math.floor(input.refundPaise ?? 0), 0), Math.max(remaining, 0));
        if (refundPaise > 0) {
          await client.query(
            "UPDATE payments SET refunded_paise = refunded_paise + $2, updated_at = now() WHERE order_id = $1",
            [order.id, refundPaise],
          );
          await client.query(
            `INSERT INTO ledger_entries (order_id, account, kind, amount_paise)
             VALUES ($1, 'CUSTOMER', 'REFUND_CREDIT', $2), ($1, 'SHOP', 'REFUND_DEBIT', $2)`,
            [order.id, refundPaise],
          );
        }
      }

      const updated = await one<IssueRow>(
        client,
        `UPDATE issues
            SET status = $2, refund_paise = $3, resolved_by = $4, resolution_note = $5, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [issueId, input.status, input.status === "RESOLVED" ? refundPaise : locked.refund_paise, actor.id, input.note?.trim() || null],
      );
      if (!updated) throw AppError.internal("issue_update_failed", "Issue could not be updated");
      return this.present(updated);
    }).then((issue) => {
      this.realtime.emitToUser(issue.reporterId, "issue.updated", { issueId: issue.id, orderId: issue.orderId, status: issue.status });
      return issue;
    });
  }

  async listAdmin(actor: { id: string; role: Role }, status?: string) {
    if (actor.role !== "ADMIN") throw AppError.forbidden("admin_required", "Only admins list all issues");
    const rows = await this.db.query<IssueRow>(
      `SELECT i.* FROM issues i ${status ? "WHERE i.status = $1" : ""} ORDER BY i.created_at DESC LIMIT 200`,
      status ? [status] : [],
    );
    return rows.map((row) => this.present(row));
  }

  private present(row: IssueRow) {
    return {
      id: row.id,
      orderId: row.order_id,
      reporterId: row.reporter_id,
      reporterRole: row.reporter_role,
      type: row.type,
      description: row.description,
      status: row.status,
      refundPaise: row.refund_paise,
      resolvedBy: row.resolved_by,
      resolutionNote: row.resolution_note,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }
}
