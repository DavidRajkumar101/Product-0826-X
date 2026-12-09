import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/errors";
import { Db } from "../../db/db.service";

interface OrderMoneyRow {
  id: string;
  status: string;
  shop_id: string;
  customer_id: string;
  items_total_paise: number;
  delivery_fee_paise: number;
  platform_fee_paise: number;
  tax_paise: number;
  total_paise: number;
  commission_paise: number;
  rider_payout_paise: number;
}

export interface LedgerEntry {
  id: string;
  order_id: string;
  account: "SHOP" | "RIDER" | "PLATFORM" | "CUSTOMER";
  kind: string;
  amount_paise: number;
  created_at: Date;
}

/**
 * Append-only money ledger. One order posts exactly three entries:
 * shop payable, rider payable, platform margin. They sum to the order total,
 * which is the invariant that keeps settlement auditable.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly db: Db) {}

  async postOrderSettlement(orderId: string): Promise<{ posted: boolean; entries: LedgerEntry[] }> {
    return this.db.tx(async (client) => {
      const orderResult = await client.query<OrderMoneyRow>(
        "SELECT * FROM orders WHERE id = $1 FOR UPDATE",
        [orderId],
      );
      const order = orderResult.rows[0];
      if (!order) throw AppError.notFound("order_not_found", "Order not found");
      if (!["DELIVERED", "COMPLETED"].includes(order.status)) {
        throw AppError.conflict("order_not_settleable", "Only delivered orders settle");
      }

      const existing = await client.query<LedgerEntry>(
        "SELECT * FROM ledger_entries WHERE order_id = $1 ORDER BY account",
        [orderId],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        return { posted: false, entries: existing.rows };
      }

      const shopPayable = order.items_total_paise - order.commission_paise;
      const riderPayable = order.rider_payout_paise;
      const platformMargin = order.total_paise - shopPayable - riderPayable;

      const rows: { account: LedgerEntry["account"]; kind: string; amount: number }[] = [
        { account: "SHOP", kind: "ORDER_SHOP_PAYABLE", amount: shopPayable },
        { account: "RIDER", kind: "ORDER_RIDER_PAYABLE", amount: riderPayable },
        { account: "PLATFORM", kind: "ORDER_PLATFORM_MARGIN", amount: platformMargin },
      ];

      const inserted: LedgerEntry[] = [];
      for (const row of rows) {
        const result = await client.query<LedgerEntry>(
          `INSERT INTO ledger_entries (order_id, account, kind, amount_paise)
           VALUES ($1,$2,$3,$4) RETURNING *`,
          [orderId, row.account, row.kind, row.amount],
        );
        inserted.push(result.rows[0]!);
      }

      const ledgerTotal = inserted.reduce((sum, entry) => sum + entry.amount_paise, 0);
      if (ledgerTotal !== order.total_paise) {
        throw new AppError(
          "ledger_imbalance",
          `Ledger does not balance for order ${orderId}: ${ledgerTotal} != ${order.total_paise}`,
          500,
        );
      }

      return { posted: true, entries: inserted };
    });
  }

  async orderEntries(orderId: string): Promise<LedgerEntry[]> {
    return this.db.query<LedgerEntry>(
      "SELECT * FROM ledger_entries WHERE order_id = $1 ORDER BY account",
      [orderId],
    );
  }

  async riderEarnings(riderId: string, from?: string, to?: string) {
    const rows = await this.db.query<{ order_id: string; amount_paise: number; created_at: Date; code: string }>(
      `SELECT le.order_id, le.amount_paise, le.created_at, o.code
         FROM ledger_entries le
         JOIN delivery_jobs j ON j.order_id = le.order_id
         JOIN orders o ON o.id = le.order_id
        WHERE le.account = 'RIDER' AND j.rider_id = $1
          AND ($2::timestamptz IS NULL OR le.created_at >= $2)
          AND ($3::timestamptz IS NULL OR le.created_at < $3)
        ORDER BY le.created_at DESC`,
      [riderId, from ?? null, to ?? null],
    );
    return {
      totalPaise: rows.reduce((sum, row) => sum + row.amount_paise, 0),
      jobCount: rows.length,
      entries: rows,
    };
  }

  async shopStatement(shopId: string) {
    const rows = await this.db.query(
      `SELECT le.kind, le.amount_paise, le.created_at, o.code
         FROM ledger_entries le JOIN orders o ON o.id = le.order_id
        WHERE o.shop_id = $1 AND le.account = 'SHOP'
        ORDER BY le.created_at DESC LIMIT 100`,
      [shopId],
    );
    const total = rows.reduce(
      (sum, row) => sum + Number((row as { amount_paise: number }).amount_paise),
      0,
    );
    return { payablePaise: total, entries: rows };
  }

  async platformSummary() {
    const row = await this.db.one<{ gmv: string; margin: string; orders: string }>(
      `SELECT COALESCE(sum(o.total_paise) FILTER (WHERE o.status IN ('DELIVERED','COMPLETED')), 0)::text AS gmv,
              COALESCE(sum(le.amount_paise) FILTER (WHERE le.account = 'PLATFORM'), 0)::text AS margin,
              count(DISTINCT o.id)::text AS orders
         FROM orders o LEFT JOIN ledger_entries le ON le.order_id = o.id`,
    );
    return {
      gmvPaise: Number(row?.gmv ?? 0),
      platformMarginPaise: Number(row?.margin ?? 0),
      orderCount: Number(row?.orders ?? 0),
    };
  }
}
