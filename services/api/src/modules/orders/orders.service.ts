import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import {
  assertTransition,
  canSeeRiderLiveLocation,
  clampTip,
  computeLandedCost,
  isSchedulableTime,
  percentOf,
  transitionActors,
  type OrderStatus,
  type Role,
} from "@nego/domain";
import type { PoolClient } from "pg";
import {
  generateDeliveryCode,
  generateOrderCode,
  hashSecret,
  verifySecret,
} from "../../common/crypto";
import { AppError } from "../../common/errors";
import { RealtimeGateway } from "../../common/realtime.gateway";
import { Settings } from "../../common/settings.service";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";
import { CatalogService, type ShopRow } from "../catalog/catalog.service";
import { LedgerService } from "../ledger/ledger.service";
import { MediaService } from "../media/media.service";
// Imported for a deferred ModuleRef lookup only (payments ↔ orders is circular);
// never referenced at module evaluation time.
import { PaymentsService } from "../payments/payments.service";
import { PushService } from "../push/push.service";
import { WalletService } from "../wallet/wallet.service";
import { OsrmService } from "./osrm.service";

export interface CheckoutInput {
  offerId?: string;
  shopId?: string;
  items?: { shopProductId: string; quantity: number }[];
  addressId?: string;
  recipient?: { name: string; phone: string };
  paymentMethod?: "COD" | "UPI" | "CARD";
  couponCode?: string;
  tipPaise?: number;
  walletPaise?: number;
  scheduledFor?: string;
  slotId?: string;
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
}

interface DeliverySnapshot {
  addressId: string;
  label: string;
  line1: string;
  line2: string | null;
  area: string | null;
  city: string;
  pincode: string | null;
  instructions: string | null;
  lat: number;
  lng: number;
  recipientName: string;
  recipientPhone: string;
  distanceM: number;
}

interface OrderRow {
  id: string;
  code: string;
  customer_id: string;
  shop_id: string;
  offer_id: string | null;
  address_id: string | null;
  delivery_label: string | null;
  delivery_line1: string | null;
  delivery_line2: string | null;
  delivery_area: string | null;
  delivery_city: string | null;
  delivery_pincode: string | null;
  delivery_instructions: string | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  recipient_name: string | null;
  recipient_phone: string | null;
  status: OrderStatus;
  mode: string;
  items_total_paise: number;
  delivery_fee_paise: number;
  platform_fee_paise: number;
  tax_paise: number;
  discount_paise: number;
  total_paise: number;
  commission_paise: number;
  rider_payout_paise: number;
  payment_method: string;
  payment_status: string;
  pickup_otp_hash: string | null;
  delivery_otp_hash: string | null;
  placed_at: Date;
  confirmed_at: Date | null;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  cancellation_reason: string | null;
  coupon_code: string | null;
  scheduled_for: Date | null;
  slot_id: string | null;
  tip_paise: number;
}

interface CheckoutLine {
  shopProductId: string;
  productId: string;
  name: string;
  unit: string;
  quantity: number;
  unitPricePaise: number;
}

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrdersService.name);
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly catalog: CatalogService,
    private readonly ledger: LedgerService,
    private readonly realtime: RealtimeGateway,
    private readonly config: AppConfig,
    private readonly osrm: OsrmService,
    private readonly wallet: WalletService,
    private readonly media: MediaService,
    private readonly push: PushService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private sweeper?: NodeJS.Timeout;

  onModuleInit() {
    // Scheduled orders get their delivery job offered when their time arrives.
    this.sweeper = setInterval(() => {
      this.dispatchScheduled().catch(() => undefined);
    }, 30_000);
  }

  onModuleDestroy() {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  private async dispatchScheduled() {
    const due = await this.db.query<OrderRow>(
      `SELECT o.* FROM orders o
        WHERE o.status = 'CONFIRMED' AND o.scheduled_for IS NOT NULL AND o.scheduled_for <= now()
          AND NOT EXISTS (SELECT 1 FROM delivery_jobs j WHERE j.order_id = o.id)
        LIMIT 20`,
    );
    for (const order of due) {
      await this.db.query(
        `INSERT INTO delivery_jobs (order_id, status, payout_paise, tip_paise, distance_m, offered_at)
         VALUES ($1, 'OFFERED', $2, $3, 0, now())
         ON CONFLICT DO NOTHING`,
        [order.id, order.rider_payout_paise, order.tip_paise],
      );
      this.realtime.emitToShop(order.shop_id, "order.created", {
        orderId: order.id,
        code: order.code,
        scheduled: true,
        totalPaise: order.total_paise,
      });
      this.realtime.emitToEligibleRiders("rider.job.offered", {
        orderId: order.id,
        payoutPaise: order.rider_payout_paise + order.tip_paise,
        distanceM: 0,
      });
    }
  }

  // ------------------------------------------------------------ checkout

  private async lockOpenShopTx(client: PoolClient, shopId: string): Promise<ShopRow> {
    const result = await client.query<ShopRow>("SELECT * FROM shops WHERE id = $1 FOR UPDATE", [shopId]);
    const shop = result.rows[0];
    if (!shop) throw AppError.notFound("shop_not_found", "Shop not found");
    if (shop.status !== "APPROVED" || !shop.is_active || !shop.is_open) {
      throw AppError.conflict("shop_unavailable", "This shop is not accepting orders");
    }
    return shop;
  }

  private normalizeRecipientPhone(input: string): string {
    const digits = input.replace(/\D/g, "");
    const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (!/^[6-9]\d{9}$/.test(local)) {
      throw AppError.badRequest("invalid_recipient_phone", "Enter a valid 10-digit Indian mobile number");
    }
    return `+91${local}`;
  }

  /** Locks and copies the delivery destination before any stock is reserved. */
  private async resolveDeliveryTx(
    client: PoolClient,
    customerId: string,
    shop: ShopRow,
    addressId: string | null | undefined,
    recipient?: { name: string; phone: string },
  ): Promise<DeliverySnapshot> {
    const addressResult = addressId
      ? await client.query<AddressRow>(
          "SELECT * FROM addresses WHERE id = $1 AND customer_id = $2 FOR UPDATE",
          [addressId, customerId],
        )
      : await client.query<AddressRow>(
          `SELECT * FROM addresses WHERE customer_id = $1
           ORDER BY is_default DESC, created_at LIMIT 1 FOR UPDATE`,
          [customerId],
        );
    const address = addressResult.rows[0];
    if (!address) {
      if (addressId) {
        throw AppError.badRequest(
          "invalid_delivery_address",
          "Choose a valid delivery address from your address book",
        );
      }
      throw AppError.badRequest(
        "delivery_address_required",
        "Add a delivery address before placing your order",
      );
    }

    const customer = (await client.query<{ phone: string; display_name: string | null }>(
      `SELECT u.phone, cp.display_name FROM users u
       LEFT JOIN customer_profiles cp ON cp.user_id = u.id WHERE u.id = $1`,
      [customerId],
    )).rows[0];
    if (!customer) throw AppError.unauthorized("customer_not_found", "Customer account no longer exists");

    const explicitName = recipient?.name.trim();
    if (recipient && (!explicitName || explicitName.length > 80)) {
      throw AppError.badRequest("invalid_recipient_name", "Recipient name must be between 1 and 80 characters");
    }
    const savedRecipient = address.recipient_name?.trim() && address.recipient_phone
      ? { name: address.recipient_name.trim(), phone: address.recipient_phone }
      : null;
    const recipientName = explicitName ?? savedRecipient?.name ?? customer.display_name?.trim() ?? "Customer";
    const recipientPhone = this.normalizeRecipientPhone(
      recipient?.phone ?? savedRecipient?.phone ?? customer.phone,
    );

    const distanceResult = await client.query<{ distance_m: number }>(
      `SELECT earth_distance(ll_to_earth($1, $2), ll_to_earth($3, $4)) AS distance_m`,
      [shop.lat, shop.lng, address.lat, address.lng],
    );
    const distanceM = Math.round(distanceResult.rows[0]?.distance_m ?? 0);
    const serviceRadiusM = await this.settings.number(
      "discovery_radius_m",
      this.config.shopDiscoveryRadiusM,
    );
    if (distanceM > serviceRadiusM) {
      throw AppError.conflict(
        "address_not_serviceable",
        "This shop does not deliver to the selected address",
        { serviceRadiusM },
      );
    }

    return {
      addressId: address.id,
      label: address.label,
      line1: address.line1,
      line2: address.line2,
      area: address.area,
      city: address.city,
      pincode: address.pincode,
      instructions: address.delivery_instructions,
      lat: address.lat,
      lng: address.lng,
      recipientName,
      recipientPhone,
      distanceM,
    };
  }

  async checkout(customerId: string, input: CheckoutInput) {
    if (input.offerId) return this.checkoutOffer(customerId, input);
    return this.checkoutFixed(customerId, input);
  }

  private async checkoutOffer(customerId: string, input: CheckoutInput) {
    const outcome = await this.db.tx(async (client) => {
      const offerRow = await client.query<{
        id: string;
        request_id: string;
        shop_id: string;
        status: string;
        items_total_paise: number;
        delivery_fee_paise: number;
        platform_fee_paise: number;
        tax_paise: number;
        total_paise: number;
        distance_m: number;
        expires_at: Date;
        customer_id: string;
        mode: string;
        address_id: string | null;
      }>(
        `SELECT o.*, pr.customer_id, pr.mode, pr.address_id
           FROM shop_offers o JOIN price_requests pr ON pr.id = o.request_id
          WHERE o.id = $1 FOR UPDATE OF o, pr`,
        [input.offerId],
      );
      const offer = offerRow.rows[0];
      if (!offer) throw AppError.notFound("offer_not_found", "Offer not found");
      if (offer.customer_id !== customerId) {
        throw AppError.forbidden("offer_not_yours", "This offer belongs to another customer");
      }
      const existingOrder = await client.query<{ id: string }>(
        "SELECT id FROM orders WHERE offer_id = $1",
        [offer.id],
      );
      if (existingOrder.rows[0]) {
        throw AppError.conflict("offer_already_ordered", "This offer already has an order", {
          orderId: existingOrder.rows[0].id,
        });
      }
      if (offer.expires_at.getTime() <= Date.now()) {
        throw AppError.conflict("offer_expired", "This offer has expired");
      }

      const selectable = ["ACCEPTED_AT_TARGET", "COUNTERED"].includes(offer.status);
      if (offer.status !== "SELECTED" && !selectable) {
        throw AppError.conflict("offer_not_checkoutable", `Offer is ${offer.status.toLowerCase()}`, {
          status: offer.status,
        });
      }
      const shop = await this.lockOpenShopTx(client, offer.shop_id);
      const delivery = await this.resolveDeliveryTx(
        client,
        customerId,
        shop,
        input.addressId ?? offer.address_id,
        input.recipient,
      );
      if (selectable) {
        await client.query("UPDATE shop_offers SET status = 'SELECTED' WHERE id = $1", [offer.id]);
        await client.query(
          `UPDATE shop_offers SET status = 'INVALIDATED'
            WHERE request_id = $1 AND id <> $2 AND status IN ('SUBMITTED','ACCEPTED_AT_TARGET','COUNTERED')`,
          [offer.request_id, offer.id],
        );
        await client.query("UPDATE price_requests SET status = 'SELECTED' WHERE id = $1", [
          offer.request_id,
        ]);
      }

      const linesResult = await client.query<{
        shop_product_id: string;
        product_id: string;
        name: string;
        unit: string;
        quantity: number;
        unit_price_paise: number;
        stock_qty: number;
      }>(
        `SELECT oi.shop_product_id, sp.product_id, p.name, p.unit, oi.quantity, oi.unit_price_paise, sp.stock_qty
           FROM offer_items oi
           JOIN shop_products sp ON sp.id = oi.shop_product_id
           JOIN products p ON p.id = sp.product_id
          WHERE oi.offer_id = $1
          ORDER BY p.name
          FOR UPDATE OF sp`,
        [offer.id],
      );
      if (linesResult.rowCount === 0) {
        throw AppError.conflict("offer_empty", "This offer has no items");
      }
      const lines: CheckoutLine[] = linesResult.rows.map((row) => ({
        shopProductId: row.shop_product_id,
        productId: row.product_id,
        name: row.name,
        unit: row.unit,
        quantity: row.quantity,
        unitPricePaise: row.unit_price_paise,
      }));

      const order = await this.createOrderTx(client, {
        customerId,
        shopId: offer.shop_id,
        offerId: offer.id,
        addressId: delivery.addressId,
        delivery,
        mode: offer.mode === "FIXED" ? "FIXED" : offer.mode,
        lines,
        deliveryFeePaise: offer.delivery_fee_paise,
        platformFeePaise: offer.platform_fee_paise,
        taxPaise: offer.tax_paise,
        distanceM: delivery.distanceM,
        paymentMethod: input.paymentMethod ?? "COD",
        couponCode: input.couponCode,
        tipPaise: input.tipPaise,
        walletPaise: input.walletPaise,
        scheduledFor: input.scheduledFor,
        slotId: input.slotId,
      });

      return order;
    });

    return this.afterCheckout(outcome);
  }

  private async checkoutFixed(customerId: string, input: CheckoutInput) {
    if (!input.shopId || !input.items || input.items.length === 0) {
      throw AppError.badRequest(
        "checkout_input_required",
        "Provide offerId, or shopId with items for fixed-price checkout",
      );
    }
    const platformFee = await this.settings.number("platform_fee_paise", this.config.platformFeePaise);
    const taxBps = await this.settings.number("tax_bps", this.config.taxBps);

    const outcome = await this.db.tx(async (client) => {
      const shop = await this.lockOpenShopTx(client, input.shopId!);
      const delivery = await this.resolveDeliveryTx(
        client,
        customerId,
        shop,
        input.addressId,
        input.recipient,
      );
      const ids = input.items!.map((item) => item.shopProductId);
      const listings = await client.query<{
        id: string;
        product_id: string;
        price_paise: number;
        stock_qty: number;
        is_available: boolean;
        name: string;
        unit: string;
      }>(
        `SELECT sp.id, sp.product_id, sp.price_paise, sp.stock_qty, sp.is_available, p.name, p.unit
           FROM shop_products sp JOIN products p ON p.id = sp.product_id
          WHERE sp.id = ANY($1::uuid[]) AND sp.shop_id = $2
          FOR UPDATE OF sp`,
        [ids, shop.id],
      );
      const byId = new Map(listings.rows.map((row) => [row.id, row]));

      const lines: CheckoutLine[] = input.items!.map((item) => {
        const listing = byId.get(item.shopProductId);
        if (!listing) {
          throw AppError.badRequest("listing_not_in_shop", "An item does not belong to this shop");
        }
        if (!listing.is_available || listing.stock_qty < item.quantity) {
          throw AppError.conflict("insufficient_stock", `Not enough stock for ${listing.name}`, {
            shopProductId: listing.id,
            available: listing.stock_qty,
            requested: item.quantity,
          });
        }
        return {
          shopProductId: listing.id,
          productId: listing.product_id,
          name: listing.name,
          unit: listing.unit,
          quantity: item.quantity,
          unitPricePaise: listing.price_paise,
        };
      });

      const breakdown = computeLandedCost({
        items: lines.map((line) => ({ unitPricePaise: line.unitPricePaise, quantity: line.quantity })),
        deliveryFeePaise: shop.delivery_fee_paise,
        platformFeePaise: platformFee,
        taxBps,
      });
      return this.createOrderTx(client, {
        customerId,
        shopId: shop.id,
        offerId: null,
        addressId: delivery.addressId,
        delivery,
        mode: "FIXED",
        lines,
        deliveryFeePaise: breakdown.deliveryFeePaise,
        platformFeePaise: breakdown.platformFeePaise,
        taxPaise: breakdown.taxPaise,
        distanceM: delivery.distanceM,
        paymentMethod: input.paymentMethod ?? "COD",
        couponCode: input.couponCode,
        tipPaise: input.tipPaise,
        walletPaise: input.walletPaise,
        scheduledFor: input.scheduledFor,
        slotId: input.slotId,
      });
    });

    return this.afterCheckout(outcome);
  }

  /** Shared order creation: reserves stock, creates the job, records events. */
  private async createOrderTx(
    client: PoolClient,
    input: {
      customerId: string;
      shopId: string;
      offerId: string | null;
      addressId: string | null;
      delivery: DeliverySnapshot;
      mode: string;
      lines: CheckoutLine[];
      deliveryFeePaise: number;
      platformFeePaise: number;
      taxPaise: number;
      distanceM: number;
      paymentMethod: "COD" | "UPI" | "CARD";
      couponCode?: string;
      tipPaise?: number;
      walletPaise?: number;
      scheduledFor?: string;
      slotId?: string;
    },
  ) {
    const itemsTotal = input.lines.reduce(
      (total, line) => total + line.unitPricePaise * line.quantity,
      0,
    );

    // Audit fix O7: enforce the shop's minimum order. The shop row is already
    // locked FOR UPDATE by the caller in this same tx, so this read is race-free.
    const minOrder = await client.query<{ min_order_paise: number }>(
      "SELECT min_order_paise FROM shops WHERE id = $1",
      [input.shopId],
    );
    if (itemsTotal < (minOrder.rows[0]?.min_order_paise ?? 0)) {
      throw AppError.conflict("below_min_order", "This order is below the shop's minimum order amount", {
        minOrderPaise: minOrder.rows[0]?.min_order_paise ?? 0,
        itemsTotalPaise: itemsTotal,
      });
    }

    // Coupon pricing happens inside the tx so used_count increments atomically.
    const { discountPaise, couponCode } = await this.wallet.priceCoupon(client, input.couponCode, itemsTotal);
    const total = Math.max(
      itemsTotal + input.deliveryFeePaise + input.platformFeePaise + input.taxPaise - discountPaise,
      0,
    );
    const tipPaise = clampTip(input.tipPaise, this.config.maxTipPaise);

    // Delivery slot: required when the shop offers slots; capacity is per day.
    let slotId: string | null = null;
    const activeSlots = await client.query<{ id: string; capacity: number }>(
      "SELECT id, capacity FROM shop_delivery_slots WHERE shop_id = $1 AND active",
      [input.shopId],
    );
    if ((activeSlots.rowCount ?? 0) > 0) {
      if (!input.slotId) {
        throw AppError.badRequest("slot_required", "This shop delivers in time slots — choose one");
      }
      const slot = activeSlots.rows.find((row) => row.id === input.slotId);
      if (!slot) throw AppError.badRequest("invalid_slot", "That slot does not belong to this shop or is inactive");
      const used = await client.query<{ used: string }>(
        `SELECT count(*)::text AS used FROM orders
          WHERE slot_id = $1 AND created_at::date = current_date
            AND status NOT IN ('CANCELLED','REFUNDED','CANCELLATION_REQUESTED')`,
        [slot.id],
      );
      if (Number(used.rows[0]?.used ?? 0) >= slot.capacity) {
        throw AppError.conflict("slot_full", "That delivery slot is full today");
      }
      slotId = slot.id;
    }

    // Scheduled orders: 30 minutes .. 7 days ahead.
    let scheduledFor: Date | null = null;
    if (input.scheduledFor) {
      if (!isSchedulableTime(input.scheduledFor)) {
        throw AppError.badRequest(
          "scheduled_window",
          "Scheduled orders must be between 30 minutes and 7 days from now",
        );
      }
      scheduledFor = new Date(input.scheduledFor);
    }

    // Wallet: lock the row, then debit up to the requested amount atomically.
    await client.query(
      "INSERT INTO wallets (user_id, balance_paise) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING",
      [input.customerId],
    );
    const walletRow = await client.query<{ balance_paise: number }>(
      "SELECT balance_paise FROM wallets WHERE user_id = $1 FOR UPDATE",
      [input.customerId],
    );
    const walletAvailable = walletRow.rows[0]?.balance_paise ?? 0;
    const walletRequested = Math.max(Math.floor(input.walletPaise ?? 0), 0);
    if (walletRequested > walletAvailable) {
      throw AppError.conflict("insufficient_wallet_balance", "Wallet balance too low", {
        balancePaise: walletAvailable,
      });
    }

    const commissionBps = await this.settings.number("commission_bps", this.config.commissionBps);
    const commission = percentOf(itemsTotal, commissionBps);
    const basePayout = await this.settings.number(
      "rider_payout_base_paise",
      this.config.riderPayoutBasePaise,
    );
    const perKm = await this.settings.number(
      "rider_payout_per_km_paise",
      this.config.riderPayoutPerKmPaise,
    );
    const riderPayout = basePayout + Math.round((input.distanceM / 1000) * perKm);

    // The wallet can fully cover the order: then it is paid and confirmed at once.
    const walletApplied = Math.min(walletRequested, total + tipPaise);
    const payableNow = total + tipPaise - walletApplied;
    const paymentStatus =
      payableNow <= 0 ? "PAID" : input.paymentMethod === "COD" ? "COD_DUE" : "PENDING";
    const initialStatus: OrderStatus =
      paymentStatus !== "PENDING" ? "CONFIRMED" : "AWAITING_PAYMENT";

    const pickupCode = generateDeliveryCode();
    const deliveryCode = generateDeliveryCode();

    let order: OrderRow | undefined;
    for (let attempt = 0; attempt < 5 && !order; attempt += 1) {
      try {
        const result = await client.query<OrderRow>(
          `INSERT INTO orders (code, customer_id, shop_id, offer_id, address_id, status, mode,
                               items_total_paise, delivery_fee_paise, platform_fee_paise, tax_paise,
                               discount_paise, total_paise, commission_paise, rider_payout_paise, tip_paise,
                               payment_method, payment_status, pickup_otp_hash, delivery_otp_hash,
                               delivery_label, delivery_line1, delivery_line2, delivery_area, delivery_city,
                               delivery_pincode, delivery_instructions, delivery_lat, delivery_lng,
                               recipient_name, recipient_phone, coupon_code, scheduled_for, slot_id,
                               confirmed_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
                   $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,
                   CASE WHEN $6 = 'CONFIRMED' THEN now() ELSE NULL END)
           RETURNING *`,
          [
            generateOrderCode(),
            input.customerId,
            input.shopId,
            input.offerId,
            input.addressId,
            initialStatus,
            input.mode,
            itemsTotal,
            input.deliveryFeePaise,
            input.platformFeePaise,
            input.taxPaise,
            discountPaise,
            total,
            commission,
            riderPayout,
            tipPaise,
            input.paymentMethod,
            paymentStatus,
            hashSecret(pickupCode),
            hashSecret(deliveryCode),
            input.delivery.label,
            input.delivery.line1,
            input.delivery.line2,
            input.delivery.area,
            input.delivery.city,
            input.delivery.pincode,
            input.delivery.instructions,
            input.delivery.lat,
            input.delivery.lng,
            input.delivery.recipientName,
            input.delivery.recipientPhone,
            couponCode,
            scheduledFor,
            slotId,
          ],
        );
        order = result.rows[0];
      } catch (error) {
        const databaseError = error as { code?: string; constraint?: string };
        if (databaseError.code !== "23505") throw error;
        if (databaseError.constraint === "orders_one_offer_order_idx") {
          throw AppError.conflict("offer_already_ordered", "This offer already has an order");
        }
        if (databaseError.constraint && databaseError.constraint !== "orders_code_key") throw error;
      }
    }
    if (!order) throw new AppError("order_code_collision", "Could not allocate an order code", 500);

    if (walletApplied > 0) {
      await this.wallet.debit(client, input.customerId, walletApplied, "ORDER_PAYMENT", order.id);
    }

    for (const line of input.lines) {
      const reserved = await client.query(
        `UPDATE shop_products SET stock_qty = stock_qty - $2, updated_at = now()
          WHERE id = $1 AND stock_qty >= $2 RETURNING stock_qty`,
        [line.shopProductId, line.quantity],
      );
      if (reserved.rowCount === 0) {
        throw AppError.conflict("insufficient_stock", `Stock changed for ${line.name}`, {
          shopProductId: line.shopProductId,
        });
      }
      await client.query(
        `INSERT INTO order_items (order_id, product_id, shop_product_id, name_snapshot, unit_snapshot,
                                  quantity, unit_price_paise, line_total_paise)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          order.id,
          line.productId,
          line.shopProductId,
          line.name,
          line.unit,
          line.quantity,
          line.unitPricePaise,
          line.unitPricePaise * line.quantity,
        ],
      );
      await client.query(
        `INSERT INTO inventory_reservations (order_id, shop_product_id, quantity)
         VALUES ($1,$2,$3)`,
        [order.id, line.shopProductId, line.quantity],
      );
      await client.query(
        `INSERT INTO inventory_movements (shop_product_id, delta, reason, order_id)
         VALUES ($1,$2,'ORDER_RESERVED',$3)`,
        [line.shopProductId, -line.quantity, order.id],
      );
    }

    await client.query(
      `INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role)
       VALUES ($1, NULL, $2, $3, 'CUSTOMER')`,
      [order.id, initialStatus, input.customerId],
    );

    await client.query(
      `INSERT INTO payments (order_id, provider, method, amount_paise, status)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        order.id,
        paymentStatus === "PAID" ? "wallet" : input.paymentMethod === "COD" ? "cash" : this.config.razorpayEnabled ? "razorpay" : "razorpay-stub",
        paymentStatus === "PAID" ? "WALLET" : input.paymentMethod,
        payableNow,
        paymentStatus,
      ],
    );

    // Scheduled orders wait for the sweeper; everything else is offered now.
    if (initialStatus === "CONFIRMED" && !scheduledFor) {
      await client.query(
        `INSERT INTO delivery_jobs (order_id, status, payout_paise, tip_paise, distance_m, offered_at)
         VALUES ($1, 'OFFERED', $2, $3, $4, now())`,
        [order.id, riderPayout, tipPaise, input.distanceM],
      );
    }

    return {
      order,
      pickupCode,
      deliveryCode,
      lines: input.lines,
      commission,
      riderPayout,
    };
  }

  private async afterCheckout(outcome: {
    order: OrderRow;
    pickupCode: string;
    deliveryCode: string;
    lines: CheckoutLine[];
    commission: number;
    riderPayout: number;
  }) {
    const { order } = outcome;
    this.db.afterCommit(() => {
      if (order.status === "CONFIRMED") {
        this.realtime.emitToCustomer(order.customer_id, "order.confirmed", {
          orderId: order.id,
          code: order.code,
          status: order.status,
          totalPaise: order.total_paise,
          scheduled: Boolean(order.scheduled_for),
        });
        void this.push.notifyUser(order.customer_id, {
          title: order.scheduled_for ? "Order scheduled ✅" : "Order confirmed ✅",
          body: `${order.code} is ${order.scheduled_for ? "scheduled" : "confirmed"} — track it live.`,
          data: { orderId: order.id, screen: "order" },
        });
        // Scheduled orders notify the shop and riders when the sweeper dispatches.
        if (!order.scheduled_for) {
          this.realtime.emitToShop(order.shop_id, "order.created", {
            orderId: order.id,
            code: order.code,
            itemCount: outcome.lines.reduce((count, line) => count + line.quantity, 0),
            totalPaise: order.total_paise,
          });
          this.realtime.emitToEligibleRiders("rider.job.offered", {
            orderId: order.id,
            payoutPaise: order.rider_payout_paise + order.tip_paise,
            distanceM: 0,
          });
        }
      }
    });

    return {
      ...(await this.orderDetail(order.id, { id: order.customer_id, role: "CUSTOMER" })),
      // The delivery code belongs to the customer; the pickup code goes to the shop.
      deliveryCode: outcome.deliveryCode,
    };
  }

  // --------------------------------------------------------------- reads

  async listCustomerOrders(customerId: string, limit = 20) {
    const rows = await this.db.query<OrderRow & { shop_name: string }>(
      `SELECT o.*, s.name AS shop_name
         FROM orders o JOIN shops s ON s.id = o.shop_id
        WHERE o.customer_id = $1 ORDER BY o.created_at DESC LIMIT $2`,
      [customerId, limit],
    );
    return rows.map((row) => this.presentOrder(row));
  }

  async listMerchantOrders(shopId: string, status?: string) {
    const rows = await this.db.query<OrderRow>(
      `SELECT * FROM orders WHERE shop_id = $1
        ${status ? "AND status = $3" : ""}
        ORDER BY created_at DESC LIMIT $2`,
      status ? [shopId, 50, status] : [shopId, 50],
    );
    return rows.map((row) => this.presentOrder(row));
  }

  async listRiderOrders(riderId: string) {
    const rows = await this.db.query<OrderRow & { job_status: string; payout_paise: number }>(
      `SELECT o.*, j.status AS job_status, j.payout_paise
         FROM delivery_jobs j JOIN orders o ON o.id = j.order_id
        WHERE j.rider_id = $1 AND j.status NOT IN ('DELIVERED','CANCELLED')
        ORDER BY j.created_at DESC`,
      [riderId],
    );
    return rows.map((row) => ({ ...this.presentOrder(row), jobStatus: row.job_status, payoutPaise: row.payout_paise }));
  }

  async orderDetail(
    orderId: string,
    actor: { id: string; role: Role },
  ): Promise<Record<string, unknown>> {
    const order = await this.db.one<OrderRow>("SELECT * FROM orders WHERE id = $1", [orderId]);
    if (!order) throw AppError.notFound("order_not_found", "Order not found");

    let allowed = actor.role === "ADMIN" || order.customer_id === actor.id;
    if (!allowed && actor.role === "MERCHANT") {
      const owned = await this.db.one(
        "SELECT 1 FROM shops WHERE id = $1 AND owner_user_id = $2",
        [order.shop_id, actor.id],
      );
      allowed = Boolean(owned);
    }
    if (!allowed && actor.role === "RIDER") {
      const assigned = await this.db.one(
        "SELECT 1 FROM delivery_jobs WHERE order_id = $1 AND rider_id = $2",
        [orderId, actor.id],
      );
      allowed = Boolean(assigned);
    }
    if (!allowed) throw AppError.forbidden("order_not_yours", "You cannot view this order");

    const items = await this.db.query(
      "SELECT * FROM order_items WHERE order_id = $1 ORDER BY name_snapshot",
      [orderId],
    );
    const events = await this.db.query(
      "SELECT from_status, to_status, actor_role, created_at FROM order_events WHERE order_id = $1 ORDER BY created_at",
      [orderId],
    );
    const job = await this.db.one<{ id: string; status: string; rider_id: string | null; payout_paise: number }>(
      "SELECT id, status, rider_id, payout_paise FROM delivery_jobs WHERE order_id = $1",
      [orderId],
    );
    const shop = await this.db.one("SELECT id, name, area, lat, lng, phone FROM shops WHERE id = $1", [
      order.shop_id,
    ]);
    const address = order.delivery_line1 !== null
      ? {
          id: order.address_id,
          label: order.delivery_label,
          line1: order.delivery_line1,
          line2: order.delivery_line2,
          area: order.delivery_area,
          city: order.delivery_city,
          pincode: order.delivery_pincode,
          lat: order.delivery_lat,
          lng: order.delivery_lng,
          delivery_instructions: order.delivery_instructions,
        }
      : null;
    const recipient = order.recipient_name && order.recipient_phone
      ? { name: order.recipient_name, phone: order.recipient_phone }
      : null;

    const canSeePickupCode = actor.role === "MERCHANT" || actor.role === "ADMIN";
    const canSeeDeliveryCode = order.customer_id === actor.id || actor.role === "ADMIN";

    return {
      ...this.presentOrder(order),
      shop,
      address,
      recipient,
      items,
      timeline: events,
      delivery: job,
      codeAccess: { pickup: canSeePickupCode, delivery: canSeeDeliveryCode },
      payment: { method: order.payment_method, status: order.payment_status },
    };
  }

  /** Road distance and ETA from OSRM, with a clear unavailable fallback. */
  async routeInfo(orderId: string, actor: { id: string; role: Role }) {
    const detail = await this.orderDetail(orderId, actor);
    const shop = detail.shop as { lat: number; lng: number; name: string } | null;
    const address = detail.address as { lat: number; lng: number } | null;
    if (!shop || !address) {
      return { available: false, reason: "missing_coordinates" };
    }
    try {
      const route = await this.osrm.route(shop, address);
      return {
        available: true,
        distanceM: route.distanceM,
        durationSeconds: route.durationSeconds,
        etaMinutes: Math.max(1, Math.round(route.durationSeconds / 60)),
        path: route.path,
        provider: "osrm",
      };
    } catch {
      return { available: false, reason: "routing_unavailable" };
    }
  }

  /** Rotates and returns a code to the party allowed to see it. */
  async revealCode(orderId: string, actor: { id: string; role: Role }, kind: "pickup" | "delivery") {
    // Audit fix O6: rotate the OTP hash inside a tx with the order row locked,
    // so concurrent reveals cannot hand out a stale code.
    return this.db.tx(async (client) => {
      const result = await client.query<OrderRow>("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
      const order = result.rows[0];
      if (!order) throw AppError.notFound("order_not_found", "Order not found");
      if (order.status === "CANCELLED" || order.status === "REFUNDED" || order.status === "REFUND_PENDING") {
        throw AppError.conflict("order_closed", "This order is closed");
      }
      const code = generateDeliveryCode();
      if (kind === "pickup") {
        if (actor.role !== "ADMIN") {
          const owned = await client.query("SELECT 1 FROM shops WHERE id = $1 AND owner_user_id = $2", [
            order.shop_id,
            actor.id,
          ]);
          if (owned.rowCount === 0) throw AppError.forbidden("not_shop_owner", "Only the shop can reveal the pickup code");
        }
        if (!["READY_FOR_PICKUP", "RIDER_ASSIGNED", "PICKED_UP"].includes(order.status)) {
          throw AppError.conflict("pickup_code_unavailable", "Pickup code is available once the order is ready");
        }
        await client.query("UPDATE orders SET pickup_otp_hash = $2 WHERE id = $1", [
          orderId,
          hashSecret(code),
        ]);
        return { kind, orderId, code };
      }
      if (order.customer_id !== actor.id && actor.role !== "ADMIN") {
        throw AppError.forbidden("not_customer", "Only the customer can reveal the delivery code");
      }
      if (!["PICKED_UP", "OUT_FOR_DELIVERY"].includes(order.status)) {
        throw AppError.conflict(
          "delivery_code_unavailable",
          "Delivery code is available once the rider has picked up the order",
        );
      }
      await client.query("UPDATE orders SET delivery_otp_hash = $2 WHERE id = $1", [
        orderId,
        hashSecret(code),
      ]);
      return { kind, orderId, code };
    });
  }

  async verifyPickupCode(orderId: string, code: string): Promise<boolean> {
    const order = await this.db.one<OrderRow>("SELECT * FROM orders WHERE id = $1", [orderId]);
    return Boolean(order && verifySecret(code, order.pickup_otp_hash));
  }

  async verifyDeliveryCode(orderId: string, code: string): Promise<boolean> {
    const order = await this.db.one<OrderRow>("SELECT * FROM orders WHERE id = $1", [orderId]);
    return Boolean(order && verifySecret(code, order.delivery_otp_hash));
  }

  // ------------------------------------------------------------ lifecycle

  async updateStatus(
    orderId: string,
    actor: { id: string; role: Role },
    to: string,
    reason?: string,
  ) {
    const outcome = await this.db.tx(async (client) => {
      const current = await client.query<OrderRow>(
        "SELECT * FROM orders WHERE id = $1 FOR UPDATE",
        [orderId],
      );
      const order = current.rows[0];
      if (!order) throw AppError.notFound("order_not_found", "Order not found");

      if (actor.role === "MERCHANT") {
        const owned = await client.query<{ status: string; is_active: boolean }>(
          "SELECT status, is_active FROM shops WHERE id = $1 AND owner_user_id = $2",
          [order.shop_id, actor.id],
        );
        if (owned.rowCount === 0) throw AppError.forbidden("not_shop_owner", "Order belongs to another shop");
        if (to === "SHOP_ACCEPTED" && (owned.rows[0]!.status !== "APPROVED" || !owned.rows[0]!.is_active)) {
          throw AppError.forbidden("shop_not_approved", "Shop approval is required to accept new orders");
        }
      }
      if (actor.role === "RIDER") {
        const assigned = await client.query(
          "SELECT 1 FROM delivery_jobs WHERE order_id = $1 AND rider_id = $2",
          [orderId, actor.id],
        );
        if (assigned.rowCount === 0) throw AppError.forbidden("not_assigned_rider", "You are not on this order");
      }

      try {
        assertTransition("order", order.status, to, actor.role);
      } catch (error) {
        throw AppError.conflict("invalid_transition", (error as Error).message, {
          from: order.status,
          to,
        });
      }

      await client.query<OrderRow>(
        `UPDATE orders SET status = $2,
                           cancellation_reason = COALESCE($3, cancellation_reason),
                           cancelled_at = CASE WHEN $2 = 'CANCELLED' THEN now() ELSE cancelled_at END,
                           delivered_at = CASE WHEN $2 = 'DELIVERED' THEN now() ELSE delivered_at END
          WHERE id = $1 RETURNING *`,
        [orderId, to, reason ?? null],
      );
      await client.query(
        `INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role)
         VALUES ($1,$2,$3,$4,$5)`,
        [orderId, order.status, to, actor.id, actor.role],
      );

      if (to === "CANCELLED") {
        await this.releaseStock(client, order.id);
        // Audit fix O1: a cancelled PAID order must return money. The wallet
        // portion is credited back atomically in this tx; a provider-paid
        // remainder moves to REFUND_PENDING and the provider refund runs after
        // commit (provider I/O never lives inside a transaction).
        if (order.payment_status === "PAID") {
          const walletUsed = await client.query<{ used: string }>(
            "SELECT COALESCE(sum(amount_paise), 0)::text AS used FROM wallet_transactions WHERE order_id = $1 AND type = 'DEBIT'",
            [order.id],
          );
          const walletDebit = Number(walletUsed.rows[0]?.used ?? 0);
          if (walletDebit > 0) {
            await this.wallet.credit(order.customer_id, walletDebit, "ORDER_REFUND", {
              orderId: order.id,
              client,
            });
          }
          const payment = await client.query<{
            id: string; provider: string; amount_paise: number; status: string;
          }>(
            `SELECT id, provider, amount_paise, status FROM payments
              WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
            [order.id],
          );
          const providerPaid = payment.rows[0] && payment.rows[0].status === "PAID" && payment.rows[0].amount_paise > 0;
          if (providerPaid) {
            assertTransition("order", "CANCELLED", "REFUND_PENDING", "SYSTEM");
            await client.query(
              "UPDATE orders SET status = 'REFUND_PENDING', updated_at = now() WHERE id = $1 AND status = 'CANCELLED'",
              [order.id],
            );
            await client.query(
              `INSERT INTO order_events (order_id, from_status, to_status, actor_role)
               VALUES ($1,'CANCELLED','REFUND_PENDING','SYSTEM')`,
              [order.id],
            );
            const orderId = order.id;
            this.db.afterCommit(() => {
              void this.moduleRef
                .get(PaymentsService, { strict: false })
                .refundPaidOrder(orderId)
                .catch((error: Error) =>
                  this.logger.error(`provider refund failed for order ${orderId}: ${error.message}`),
                );
            });
          } else {
            // Wallet-only payment: fully refunded above, close the loop now.
            assertTransition("order", "CANCELLED", "REFUND_PENDING", "SYSTEM");
            assertTransition("order", "REFUND_PENDING", "REFUNDED", "SYSTEM");
            await client.query(
              "UPDATE orders SET status = 'REFUNDED', updated_at = now() WHERE id = $1 AND status = 'CANCELLED'",
              [order.id],
            );
            if (payment.rows[0]) {
              await client.query(
                "UPDATE payments SET status = 'REFUNDED', refunded_paise = amount_paise, updated_at = now() WHERE id = $1",
                [payment.rows[0].id],
              );
            }
            await client.query(
              `INSERT INTO order_events (order_id, from_status, to_status, actor_role)
               VALUES ($1,'CANCELLED','REFUNDED','SYSTEM')`,
              [order.id],
            );
          }
        }
      }

      // The refund block above may have moved the order past CANCELLED
      // (REFUND_PENDING / REFUNDED); return the true final row.
      const finalRow = await client.query<OrderRow>("SELECT * FROM orders WHERE id = $1", [orderId]);
      return { before: order, after: finalRow.rows[0]! };
    });

    const { after } = outcome;
    this.realtime.emitToCustomer(after.customer_id, "order.updated", {
      orderId: after.id,
      status: after.status,
    });
    this.realtime.emitToShop(after.shop_id, "order.updated", {
      orderId: after.id,
      status: after.status,
    });

    if (after.status === "COMPLETED" || after.status === "DELIVERED") {
      await this.ledger.postOrderSettlement(after.id);
    }
    return this.orderDetail(after.id, actor);
  }

  /**
   * One idempotent, system-authorized completion path for verified gateway
   * payments and the explicitly gated development gateway. Provider validation
   * happens before this method; ownership, references and state are rechecked
   * under row locks here before stock becomes a fulfilment job.
   */
  async finalizePaidOrder(input: {
    orderId: string;
    customerId: string;
    source: "RAZORPAY" | "DEMO";
    providerOrderId: string | null;
    providerPaymentId: string;
  }) {
    const outcome = await this.db.tx(async (client) => {
      const orderResult = await client.query<OrderRow>(
        "SELECT * FROM orders WHERE id = $1 FOR UPDATE",
        [input.orderId],
      );
      const order = orderResult.rows[0];
      if (!order) throw AppError.notFound("order_not_found", "Order not found");
      if (order.customer_id !== input.customerId) {
        throw AppError.forbidden("order_not_yours", "This order belongs to another customer");
      }

      const paymentResult = await client.query<{
        id: string;
        order_id: string;
        provider: string;
        provider_order_id: string | null;
        provider_payment_id: string | null;
        amount_paise: number;
        status: string;
      }>(
        `SELECT id, order_id, provider, provider_order_id, provider_payment_id, amount_paise, status
           FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [order.id],
      );
      const payment = paymentResult.rows[0];
      if (!payment) throw AppError.notFound("payment_not_found", "Payment not found");
      // Wallet-covered portion is debited at checkout; the provider only ever
      // sees the remainder (order total + tip − wallet debit).
      const walletUsed = await client.query<{ used: string }>(
        "SELECT COALESCE(sum(amount_paise), 0)::text AS used FROM wallet_transactions WHERE order_id = $1 AND type = 'DEBIT'",
        [order.id],
      );
      const expected = order.total_paise + order.tip_paise - Number(walletUsed.rows[0]?.used ?? 0);
      if (payment.amount_paise !== expected) {
        throw AppError.conflict("payment_amount_mismatch", "Stored payment amount does not match the amount due");
      }

      if (order.payment_status === "PAID" || payment.status === "PAID" || order.status === "CONFIRMED") {
        const samePayment = payment.provider_payment_id === input.providerPaymentId &&
          payment.provider_order_id === input.providerOrderId;
        if (samePayment) return { order, payout: order.rider_payout_paise, distanceM: 0, replayed: true };
        throw AppError.conflict("order_already_paid", "This order was already paid with a different payment");
      }
      if (order.status !== "AWAITING_PAYMENT" || order.payment_status !== "PENDING") {
        throw AppError.conflict("not_awaiting_payment", "This order is not waiting for payment");
      }
      if (input.source === "RAZORPAY" && payment.provider_order_id !== input.providerOrderId) {
        throw AppError.conflict("payment_order_mismatch", "The provider order does not match this payment");
      }

      const reused = await client.query(
        "SELECT order_id FROM payments WHERE provider_payment_id = $1 AND order_id <> $2",
        [input.providerPaymentId, order.id],
      );
      if ((reused.rowCount ?? 0) > 0) {
        throw AppError.conflict("payment_already_used", "This provider payment was already used for another order");
      }

      assertTransition("order", order.status, "CONFIRMED", "SYSTEM");
      const provider = input.source === "RAZORPAY" ? "razorpay" : "razorpay-stub";
      await client.query(
        `UPDATE payments
            SET provider = $2, provider_order_id = $3, provider_payment_id = $4,
                status = 'PAID', verified_at = COALESCE(verified_at, now()), updated_at = now()
          WHERE id = $1`,
        [payment.id, provider, input.providerOrderId, input.providerPaymentId],
      );
      const updatedResult = await client.query<OrderRow>(
        `UPDATE orders
            SET status = 'CONFIRMED', payment_status = 'PAID', confirmed_at = now(), updated_at = now()
          WHERE id = $1 RETURNING *`,
        [order.id],
      );
      const updated = updatedResult.rows[0]!;

      const distance = await client.query<{ distance_m: number | null }>(
        `SELECT round(earth_distance(ll_to_earth($2, $3), ll_to_earth(s.lat, s.lng)))::int AS distance_m
           FROM shops s WHERE s.id = $1`,
        [order.shop_id, order.delivery_lat, order.delivery_lng],
      );
      const distanceM = distance.rows[0]?.distance_m ?? 1000;
      // Audit fix O3: a scheduled order paid online must NOT be offered to
      // riders at payment time — the sweeper dispatches it at scheduled_for.
      if (!order.scheduled_for || order.scheduled_for.getTime() <= Date.now()) {
        await client.query(
          `INSERT INTO delivery_jobs (order_id, status, payout_paise, tip_paise, distance_m, offered_at)
           VALUES ($1, 'OFFERED', $2, $3, $4, now()) ON CONFLICT (order_id) DO NOTHING`,
          [order.id, order.rider_payout_paise, order.tip_paise, distanceM],
        );
      }
      await client.query(
        `INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role)
         VALUES ($1, 'AWAITING_PAYMENT', 'CONFIRMED', NULL, 'SYSTEM')`,
        [order.id],
      );
      return { order: updated, payout: order.rider_payout_paise, distanceM, replayed: false };
    });

    if (!outcome.replayed) {
      this.realtime.emitToCustomer(outcome.order.customer_id, "order.confirmed", {
        orderId: outcome.order.id,
        code: outcome.order.code,
        status: "CONFIRMED",
        totalPaise: outcome.order.total_paise,
      });
      this.realtime.emitToShop(outcome.order.shop_id, "order.created", {
        orderId: outcome.order.id,
        code: outcome.order.code,
        totalPaise: outcome.order.total_paise,
      });
      this.realtime.emitToEligibleRiders("rider.job.offered", {
        orderId: outcome.order.id,
        payoutPaise: outcome.payout + outcome.order.tip_paise,
        distanceM: outcome.distanceM,
      });
    }
    return outcome;
  }

  /** Development/test-only gateway. Never available with real Razorpay keys. */
  async markPaid(orderId: string, customerId: string) {
    if (!this.config.paymentsDemoMode || this.config.razorpayEnabled) {
      throw AppError.forbidden("demo_payments_disabled", "The demo payment gateway is disabled");
    }
    const finalized = await this.finalizePaidOrder({
      orderId,
      customerId,
      source: "DEMO",
      providerOrderId: null,
      providerPaymentId: `demo-${orderId}`,
    });
    return this.orderDetail(finalized.order.id, { id: customerId, role: "CUSTOMER" });
  }

  /** One-tap reorder: rebuild a checkout from a previous order at current prices. */
  async reorder(customerId: string, orderId: string) {
    const order = await this.db.one<OrderRow & { items: { shop_product_id: string; quantity: number }[] }>(
      `SELECT o.*, COALESCE(json_agg(json_build_object('shop_product_id', oi.shop_product_id, 'quantity', oi.quantity)) FILTER (WHERE oi.shop_product_id IS NOT NULL), '[]') AS items
         FROM orders o
         LEFT JOIN order_items oi ON oi.order_id = o.id
        WHERE o.id = $1 AND o.customer_id = $2
        GROUP BY o.id`,
      [orderId, customerId],
    );
    if (!order) throw AppError.notFound("order_not_found", "Order not found");
    if (order.items.length === 0) {
      throw AppError.conflict("nothing_to_reorder", "This order has no items to reorder");
    }
    return this.checkout(customerId, {
      shopId: order.shop_id,
      items: order.items.map((item) => ({
        shopProductId: item.shop_product_id,
        quantity: item.quantity,
      })),
      addressId: order.address_id ?? undefined,
      paymentMethod: "COD",
    });
  }

  async cancelOrder(orderId: string, actor: { id: string; role: Role }, reason: string) {
    const order = await this.db.one<OrderRow>("SELECT * FROM orders WHERE id = $1", [orderId]);
    if (!order) throw AppError.notFound("order_not_found", "Order not found");
    if (order.customer_id !== actor.id && actor.role !== "ADMIN") {
      throw AppError.forbidden("not_customer", "Only the customer can cancel this order");
    }
    const target = transitionActors("order", order.status, "CANCELLED").includes(actor.role)
      ? "CANCELLED"
      : "CANCELLATION_REQUESTED";
    return this.updateStatus(orderId, actor, target, reason);
  }

  /** POD photo for an order — order participants only. */
  async podForOrder(orderId: string, actor: { id: string; role: Role }) {
    await this.orderDetail(orderId, actor); // participant authorization
    // Prefer the media key (R2/CDN or media_files); fall back to the legacy blob.
    const keyed = await this.db.one<{ key: string }>(
      "SELECT pod_photo_key AS key FROM delivery_jobs WHERE order_id = $1 AND pod_photo_key IS NOT NULL",
      [orderId],
    );
    if (keyed) {
      const url = this.media.publicUrl(keyed.key);
      if (url) return { redirect: url };
      return this.media.load(keyed.key);
    }
    return this.db.one<{ mime: string; bytes: Buffer }>(
      `SELECT j.pod_photo_mime AS mime, j.pod_photo AS bytes
         FROM delivery_jobs j
        WHERE j.order_id = $1 AND j.pod_photo IS NOT NULL`,
      [orderId],
    );
  }

  async tracking(orderId: string, actor: { id: string; role: Role }) {
    const detail = await this.orderDetail(orderId, actor);
    const job = detail.delivery as { id: string; status: string; rider_id: string | null } | null;
    let rider: unknown = null;
    if (job?.rider_id) {
      const row = await this.db.one<{
        display_name: string | null;
        vehicle_type: string;
        rating: string;
        lat: number | null;
        lng: number | null;
      }>(
        `SELECT rp.display_name, rp.vehicle_type, rp.rating::text AS rating,
                rp.current_lat AS lat, rp.current_lng AS lng
           FROM rider_profiles rp WHERE rp.user_id = $1`,
        [job.rider_id],
      );
      // Live coordinates only once the rider has accepted (order participant),
      // for the whole journey — shop-bound leg included.
      const live = canSeeRiderLiveLocation(job.status);
      rider = row
        ? {
            display_name: row.display_name,
            vehicle_type: row.vehicle_type,
            rating: Number(row.rating),
            lat: live ? row.lat : null,
            lng: live ? row.lng : null,
            job_status: job.status,
          }
        : null;
    }
    return { order: detail, rider, trackingAvailable: Boolean(rider) };
  }

  private async releaseStock(client: PoolClient, orderId: string): Promise<void> {
    const reservations = await client.query<{ id: string; shop_product_id: string; quantity: number }>(
      "SELECT id, shop_product_id, quantity FROM inventory_reservations WHERE order_id = $1 AND released_at IS NULL",
      [orderId],
    );
    for (const reservation of reservations.rows) {
      await client.query("UPDATE shop_products SET stock_qty = stock_qty + $2 WHERE id = $1", [
        reservation.shop_product_id,
        reservation.quantity,
      ]);
      await client.query(
        `INSERT INTO inventory_movements (shop_product_id, delta, reason, order_id)
         VALUES ($1,$2,'ORDER_CANCELLED',$3)`,
        [reservation.shop_product_id, reservation.quantity, orderId],
      );
      await client.query("UPDATE inventory_reservations SET released_at = now() WHERE id = $1", [
        reservation.id,
      ]);
    }
    await client.query("UPDATE delivery_jobs SET status = 'CANCELLED' WHERE order_id = $1 AND status <> 'DELIVERED'", [
      orderId,
    ]);
  }

  /**
   * Refund up to `amountPaise` of a paid order, splitting between the wallet
   * portion (credited synchronously in the caller's tx) and the provider
   * portion (refunded after commit; `refunded_paise` only moves on provider
   * success). Capped at what is actually refundable. Audit fix O1.
   * Returns { totalPaise, walletPaise, providerPaise }.
   */
  async refundOrderPortion(
    client: PoolClient,
    orderId: string,
    amountPaise: number,
    reason: string,
  ): Promise<{ totalPaise: number; walletPaise: number; providerPaise: number }> {
    const order = await client.query<{ customer_id: string }>(
      "SELECT customer_id FROM orders WHERE id = $1 FOR UPDATE",
      [orderId],
    );
    const customerId = order.rows[0]?.customer_id;
    if (!customerId) throw AppError.notFound("order_not_found", "Order not found");

    const payment = await client.query<{
      id: string; provider: string; provider_payment_id: string | null;
      amount_paise: number; status: string; refunded_paise: number;
    }>(
      `SELECT id, provider, provider_payment_id, amount_paise, status, refunded_paise
         FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [orderId],
    );
    const p = payment.rows[0];
    const providerRemaining = p && p.status === "PAID" ? Math.max(p.amount_paise - p.refunded_paise, 0) : 0;

    const walletRows = await client.query<{ debited: string; refunded: string }>(
      `SELECT COALESCE(sum(amount_paise) FILTER (WHERE type = 'DEBIT'), 0)::text AS debited,
              COALESCE(sum(amount_paise) FILTER (WHERE type = 'CREDIT' AND reason IN ('ORDER_REFUND','ISSUE_REFUND')), 0)::text AS refunded
         FROM wallet_transactions WHERE order_id = $1`,
      [orderId],
    );
    const walletRemaining = Math.max(
      Number(walletRows.rows[0]?.debited ?? 0) - Number(walletRows.rows[0]?.refunded ?? 0),
      0,
    );

    const refund = Math.min(
      Math.max(Math.floor(amountPaise), 0),
      providerRemaining + walletRemaining,
    );
    const providerPaise = Math.min(refund, providerRemaining);
    const walletPaise = refund - providerPaise;

    if (walletPaise > 0) {
      await this.wallet.credit(customerId, walletPaise, reason, { orderId, client });
      await client.query(
        `INSERT INTO ledger_entries (order_id, account, kind, amount_paise)
         VALUES ($1, 'CUSTOMER', 'REFUND_CREDIT', $2), ($1, 'SHOP', 'REFUND_DEBIT', $2)`,
        [orderId, walletPaise],
      );
    }
    if (providerPaise > 0 && p) {
      if (p.provider === "razorpay" && p.provider_payment_id) {
        // Provider I/O must not run inside the caller's transaction; on success
        // the provider portion is refunded and accounting updated afterwards.
        const targetOrderId = orderId;
        const providerAmount = providerPaise;
        this.db.afterCommit(() => {
          void this.moduleRef
            .get(PaymentsService, { strict: false })
            .refundOrderPortion(targetOrderId, providerAmount, reason)
            .catch((error: Error) =>
              this.logger.error(`provider refund failed for order ${targetOrderId}: ${error.message}`),
            );
        });
      } else {
        // Demo/stub provider: accounting only, atomically in this tx.
        await client.query(
          `UPDATE payments SET refunded_paise = refunded_paise + $2, updated_at = now()
            WHERE id = $1 AND status = 'PAID'`,
          [p.id, providerPaise],
        );
        await client.query(
          `INSERT INTO ledger_entries (order_id, account, kind, amount_paise)
           VALUES ($1, 'CUSTOMER', 'REFUND_CREDIT', $2), ($1, 'SHOP', 'REFUND_DEBIT', $2)`,
          [orderId, providerPaise],
        );
      }
    }
    return { totalPaise: refund, walletPaise, providerPaise };
  }

  /** Marks a delivered order complete and settles money. Idempotent. */
  async completeDelivered(orderId: string) {
    const order = await this.db.one<OrderRow>("SELECT * FROM orders WHERE id = $1", [orderId]);
    if (!order) throw AppError.notFound("order_not_found", "Order not found");

    await this.db.tx(async (client) => {
      const updated = await client.query(
        "UPDATE orders SET status = 'COMPLETED' WHERE id = $1 AND status = 'DELIVERED' RETURNING id",
        [orderId],
      );
      if ((updated.rowCount ?? 0) > 0) {
        await client.query(
          `INSERT INTO order_events (order_id, from_status, to_status, actor_role)
           VALUES ($1,'DELIVERED','COMPLETED','SYSTEM')`,
          [orderId],
        );
      }
    });

    await this.ledger.postOrderSettlement(orderId);
    if (order.payment_method === "COD") {
      await this.db.query(
        "UPDATE orders SET payment_status = 'PAID' WHERE id = $1 AND payment_status = 'COD_DUE'",
        [orderId],
      );
      await this.db.query(
        "UPDATE payments SET status = 'PAID' WHERE order_id = $1 AND status = 'COD_DUE'",
        [orderId],
      );
    }
    return this.orderDetail(orderId, { id: order.customer_id, role: "CUSTOMER" });
  }

  presentOrder(order: OrderRow & { shop_name?: string }) {
    return {
      id: order.id,
      code: order.code,
      status: order.status,
      mode: order.mode,
      shopId: order.shop_id,
      ...(order.shop_name ? { shopName: order.shop_name } : {}),
      customerId: order.customer_id,
      totals: {
        itemsTotalPaise: order.items_total_paise,
        deliveryFeePaise: order.delivery_fee_paise,
        platformFeePaise: order.platform_fee_paise,
        taxPaise: order.tax_paise,
        discountPaise: order.discount_paise,
        totalPaise: order.total_paise,
      },
      couponCode: order.coupon_code,
      tipPaise: order.tip_paise,
      scheduledFor: order.scheduled_for ? order.scheduled_for.toISOString() : null,
      commissionPaise: order.commission_paise,
      riderPayoutPaise: order.rider_payout_paise,
      payment: { method: order.payment_method, status: order.payment_status },
      paymentStatus: order.payment_status,
      placedAt: order.placed_at,
      confirmedAt: order.confirmed_at,
      deliveredAt: order.delivered_at,
      cancelledAt: order.cancelled_at,
    };
  }
}
