import { Injectable } from "@nestjs/common";
import {
  computeLandedCost,
  isSelectableOffer,
  percentOf,
  rankOffers,
  validateOffer,
  validateRequestInput,
  type PurchaseMode,
} from "@nego/domain";
import { AppError } from "../../common/errors";
import { RealtimeGateway } from "../../common/realtime.gateway";
import { Settings } from "../../common/settings.service";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";
import { CatalogService, type ShopRow } from "../catalog/catalog.service";

const OPEN_REQUEST_STATUSES = ["SUBMITTED", "SHOPS_NOTIFIED", "OFFERS_RECEIVED", "SELECTION_PENDING"] as const;

export interface RequestRow {
  id: string;
  customer_id: string;
  address_id: string | null;
  mode: PurchaseMode;
  status: string;
  radius_m: number;
  lat: number;
  lng: number;
  notes: string | null;
  expires_at: Date;
  created_at: Date;
}

interface RequestItemRow {
  id: string;
  request_id: string;
  product_id: string;
  quantity: number;
  target_unit_price_paise: number | null;
  max_unit_price_paise: number | null;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  image_url: string | null;
}

interface OfferRow {
  id: string;
  request_id: string;
  shop_id: string;
  status: string;
  items_total_paise: number;
  delivery_fee_paise: number;
  platform_fee_paise: number;
  tax_paise: number;
  total_paise: number;
  eta_minutes: number;
  distance_m: number;
  note: string | null;
  expires_at: Date;
  created_at: Date;
}

export interface CreateRequestInput {
  addressId?: string;
  lat?: number;
  lng?: number;
  mode: PurchaseMode;
  items: { productId: string; quantity: number; targetUnitPricePaise?: number }[];
  notes?: string;
  radiusM?: number;
}

export interface SubmitOfferInput {
  lines: { requestItemId: string; unitPricePaise: number; quantity?: number }[];
  etaMinutes: number;
  note?: string;
}

@Injectable()
export class BiddingService {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly catalog: CatalogService,
    private readonly realtime: RealtimeGateway,
    private readonly config: AppConfig,
  ) {}

  async createRequest(customerId: string, input: CreateRequestInput) {
    const location = await this.resolveLocation(customerId, input);

    const cooldown = await this.settings.number(
      "request_cooldown_seconds",
      this.config.requestCooldownSeconds,
    );
    const maxOpen = await this.settings.number("max_open_requests", this.config.maxOpenRequests);
    const maxQty = await this.settings.number(
      "max_quantity_per_item",
      this.config.maxQuantityPerItem,
    );

    // Basic shape validation first (no DB state needed); the cooldown and
    // open-request limit are re-checked inside the insert tx below (audit M7).
    const shape = validateRequestInput({
      mode: input.mode,
      items: input.items,
      maxQuantityPerItem: maxQty,
      openRequestsByCustomer: 0,
      maxOpenRequests: Number.MAX_SAFE_INTEGER,
    });
    if (!shape.ok) {
      throw AppError.badRequest("invalid_request", "The request is not valid", {
        errors: shape.errors,
      });
    }

    const productIds = input.items.map((item) => item.productId);
    const products = await this.db.query<{ id: string; name: string }>(
      "SELECT id, name FROM products WHERE id = ANY($1::uuid[]) AND is_active",
      [productIds],
    );
    if (products.length !== new Set(productIds).size) {
      const found = new Set(products.map((product) => product.id));
      throw AppError.badRequest("unknown_product", "One or more products are unavailable", {
        missing: productIds.filter((id) => !found.has(id)),
      });
    }

    const radiusM = Math.min(
      Math.max(
        input.radiusM ?? (await this.settings.number("discovery_radius_m", this.config.shopDiscoveryRadiusM)),
        100,
      ),
      10_000,
    );
    const quantities = input.items.map((item) => item.quantity);
    const eligible = await this.db.query<ShopRow & { distance_m: number }>(
      `WITH wanted AS (
         SELECT unnest($4::uuid[]) AS product_id, unnest($5::int[]) AS qty
       )
       SELECT s.*, earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) AS distance_m
         FROM shops s
         JOIN shop_products sp ON sp.shop_id = s.id AND sp.is_available
         JOIN wanted w ON w.product_id = sp.product_id AND sp.stock_qty >= w.qty
        WHERE s.status = 'APPROVED' AND s.is_active AND s.is_open
          AND ll_to_earth(s.lat, s.lng) <@ earth_box(ll_to_earth($1, $2), $3::float8)
          AND earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) <= $3::float8
          AND (SELECT count(*) FROM request_shops rs
                 JOIN price_requests pr ON pr.id = rs.request_id
                WHERE rs.shop_id = s.id AND pr.status = ANY($6::text[]) AND pr.expires_at > now()
              ) < s.max_concurrent_requests
        GROUP BY s.id
       HAVING count(DISTINCT sp.product_id) = $7`,
      [location.lat, location.lng, radiusM, productIds, quantities, [...OPEN_REQUEST_STATUSES], productIds.length],
    );

    if (eligible.length === 0) {
      throw AppError.unprocessable(
        "no_shops_available",
        "No nearby shop can fulfil this request right now",
        { radiusM },
      );
    }

    const windowSeconds = await this.settings.number(
      "bidding_window_seconds",
      this.config.biddingWindowSeconds,
    );
    const expiresAt = new Date(Date.now() + windowSeconds * 1000);

    const created = await this.db.tx(async (client) => {
      // Audit fix M7: lock the user row for the whole tx so the cooldown and
      // open-limit checks below cannot race a concurrent createRequest.
      await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [customerId]);
      const last = await client.query<{ created_at: Date }>(
        "SELECT created_at FROM price_requests WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 1",
        [customerId],
      );
      if (last.rows[0] && Date.now() - last.rows[0].created_at.getTime() < cooldown * 1000) {
        throw AppError.tooManyRequests(
          "request_cooldown",
          "You just created a request. Wait a few seconds before trying again.",
        );
      }
      const open = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM price_requests
          WHERE customer_id = $1 AND status = ANY($2::text[]) AND expires_at > now()`,
        [customerId, [...OPEN_REQUEST_STATUSES]],
      );
      const validation = validateRequestInput({
        mode: input.mode,
        items: input.items,
        maxQuantityPerItem: maxQty,
        openRequestsByCustomer: Number(open.rows[0]?.count ?? 0),
        maxOpenRequests: maxOpen,
      });
      if (!validation.ok) {
        throw AppError.badRequest("invalid_request", "The request is not valid", {
          errors: validation.errors,
        });
      }

      const request = await client.query<RequestRow>(
        `INSERT INTO price_requests (customer_id, address_id, mode, status, radius_m, lat, lng, notes, expires_at)
         VALUES ($1,$2,$3,'SHOPS_NOTIFIED',$4,$5,$6,$7,$8)
         RETURNING *`,
        [
          customerId,
          location.addressId,
          input.mode,
          radiusM,
          location.lat,
          location.lng,
          input.notes ?? null,
          expiresAt,
        ],
      );
      const row = request.rows[0]!;

      for (const item of input.items) {
        await client.query(
          `INSERT INTO request_items (request_id, product_id, quantity, target_unit_price_paise)
           VALUES ($1,$2,$3,$4)`,
          [row.id, item.productId, item.quantity, item.targetUnitPricePaise ?? null],
        );
      }

      for (const shop of eligible) {
        await client.query(
          "INSERT INTO request_shops (request_id, shop_id, distance_m) VALUES ($1,$2,$3)",
          [row.id, shop.id, Math.round(shop.distance_m)],
        );
      }

      await client.query(
        `INSERT INTO bidding_events (request_id, actor_id, actor_role, event_type, payload)
         VALUES ($1,$2,'CUSTOMER','REQUEST_CREATED',$3::jsonb)`,
        [row.id, customerId, JSON.stringify({ mode: input.mode, shops: eligible.length })],
      );

      return row;
    });

    this.db.afterCommit(() => {
      for (const shop of eligible) {
        this.realtime.emitToShop(shop.id, "bid.request.created", {
          requestId: created.id,
          mode: created.mode,
          itemCount: input.items.length,
          expiresAt: created.expires_at,
          distanceM: Math.round(shop.distance_m),
        });
      }
    });

    return this.requestDetail(created.id, customerId);
  }

  async requestDetail(requestId: string, customerId: string) {
    const request = await this.db.one<RequestRow>(
      "SELECT * FROM price_requests WHERE id = $1 AND customer_id = $2",
      [requestId, customerId],
    );
    if (!request) throw AppError.notFound("request_not_found", "Request not found");
    const items = await this.requestItems([requestId]);
    const shops = await this.db.query(
      `SELECT rs.shop_id, rs.distance_m, rs.responded_at, s.name, s.rating
         FROM request_shops rs JOIN shops s ON s.id = rs.shop_id
        WHERE rs.request_id = $1 ORDER BY rs.distance_m`,
      [requestId],
    );
    const offers = await this.listOffers(requestId, customerId);
    return { ...this.presentRequest(request), items: items.get(requestId) ?? [], shops, offers: offers.items };
  }

  async listRequests(customerId: string) {
    const rows = await this.db.query<RequestRow>(
      "SELECT * FROM price_requests WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 50",
      [customerId],
    );
    const ids = rows.map((row) => row.id);
    const items = await this.requestItems(ids);
    const offerCounts = await this.db.query<{ request_id: string; count: string }>(
      `SELECT request_id, count(*)::text AS count
         FROM shop_offers WHERE request_id = ANY($1::uuid[])
        GROUP BY request_id`,
      [ids],
    );
    const offersByRequest = new Map(offerCounts.map((row) => [row.request_id, Number(row.count)]));
    return rows.map((row) => ({
      ...this.presentRequest(row),
      items: items.get(row.id) ?? [],
      offerCount: offersByRequest.get(row.id) ?? 0,
    }));
  }

  async cancelRequest(requestId: string, customerId: string) {
    const result = await this.db.tx(async (client) => {
      const request = await client.query<RequestRow>(
        "SELECT * FROM price_requests WHERE id = $1 AND customer_id = $2 FOR UPDATE",
        [requestId, customerId],
      );
      const row = request.rows[0];
      if (!row) throw AppError.notFound("request_not_found", "Request not found");
      if (!OPEN_REQUEST_STATUSES.includes(row.status as (typeof OPEN_REQUEST_STATUSES)[number])) {
        throw AppError.conflict("request_not_open", `Request is already ${row.status.toLowerCase()}`);
      }
      await client.query("UPDATE price_requests SET status = 'CANCELLED' WHERE id = $1", [row.id]);
      await client.query(
        `UPDATE shop_offers SET status = 'INVALIDATED'
          WHERE request_id = $1 AND status IN ('SUBMITTED','ACCEPTED_AT_TARGET','COUNTERED')`,
        [row.id],
      );
      return row;
    });
    this.realtime.emitToCustomer(customerId, "bid.request.cancelled", { requestId: result.id });
    return { id: result.id, status: "CANCELLED" };
  }

  async merchantRequests(shopId: string) {
    const rows = await this.db.query<
      RequestRow & { offer_id: string | null; offer_status: string | null; distance_m: number | null }
    >(
      `SELECT pr.*, rs.distance_m, o.id AS offer_id, o.status AS offer_status
         FROM price_requests pr
         JOIN request_shops rs ON rs.request_id = pr.id AND rs.shop_id = $1
         LEFT JOIN shop_offers o ON o.request_id = pr.id AND o.shop_id = $1
        WHERE pr.status = ANY($2::text[]) AND pr.expires_at > now()
        ORDER BY pr.created_at DESC`,
      [shopId, [...OPEN_REQUEST_STATUSES]],
    );
    const items = await this.requestItems(rows.map((row) => row.id));
    return rows.map((row) => ({
      ...this.presentRequest(row),
      items: items.get(row.id) ?? [],
      myOffer: row.offer_id ? { id: row.offer_id, status: row.offer_status } : null,
      ...(row.distance_m !== undefined && row.distance_m !== null
        ? { distanceM: Math.round(Number(row.distance_m)) }
        : {}),
    }));
  }

  async submitOffer(shop: ShopRow, requestId: string, input: SubmitOfferInput) {
    const platformFee = await this.settings.number("platform_fee_paise", this.config.platformFeePaise);
    const taxBps = await this.settings.number("tax_bps", this.config.taxBps);
    const validity = await this.settings.number(
      "offer_validity_seconds",
      this.config.offerValiditySeconds,
    );

    const outcome = await this.db.tx(async (client) => {
      const requestResult = await client.query<RequestRow>(
        "SELECT * FROM price_requests WHERE id = $1 FOR UPDATE",
        [requestId],
      );
      const request = requestResult.rows[0];
      if (!request) throw AppError.notFound("request_not_found", "Request not found");
      if (request.expires_at.getTime() <= Date.now()) {
        throw AppError.conflict("request_expired", "This request has expired");
      }
      if (!OPEN_REQUEST_STATUSES.includes(request.status as (typeof OPEN_REQUEST_STATUSES)[number])) {
        throw AppError.conflict("request_closed", `Request is ${request.status.toLowerCase()}`);
      }

      const invited = await client.query(
        "SELECT 1 FROM request_shops WHERE request_id = $1 AND shop_id = $2",
        [requestId, shop.id],
      );
      if (invited.rowCount === 0) {
        throw AppError.forbidden("not_invited", "This request was not sent to your shop");
      }

      const itemsResult = await client.query<RequestItemRow & { stock_qty: number | null; min_price_paise: number | null; shop_product_id: string | null }>(
        `SELECT ri.*, p.name, p.brand, p.unit, p.pack_size, p.image_url,
                sp.id AS shop_product_id, sp.stock_qty, sp.min_price_paise
           FROM request_items ri
           JOIN products p ON p.id = ri.product_id
           LEFT JOIN shop_products sp ON sp.shop_id = $2 AND sp.product_id = ri.product_id
          WHERE ri.request_id = $1
          ORDER BY ri.id`,
        [requestId, shop.id],
      );
      const itemsById = new Map(itemsResult.rows.map((item) => [item.id, item]));

      const offerExpiresAt = new Date(
        Math.min(Date.now() + validity * 1000, request.expires_at.getTime()),
      );

      const lines = input.lines.map((line) => {
        const item = itemsById.get(line.requestItemId);
        if (!item) {
          throw AppError.badRequest("unknown_request_item", "An offer line references an item outside this request", {
            requestItemId: line.requestItemId,
          });
        }
        if (!item.shop_product_id || item.stock_qty === null) {
          throw AppError.badRequest("product_not_listed", `Your shop does not list ${item.name}`);
        }
        return {
          requestItemId: item.id,
          shopProductId: item.shop_product_id,
          quantity: line.quantity ?? item.quantity,
          unitPricePaise: line.unitPricePaise,
          minPricePaise: item.min_price_paise ?? 1,
          availableStock: item.stock_qty,
        };
      });

      const validation = validateOffer({
        requestExpiresAt: request.expires_at,
        offerExpiresAt,
        now: new Date(),
        lines,
      });
      if (!validation.ok) {
        throw AppError.badRequest("invalid_offer", "The offer is not valid", {
          errors: validation.errors,
        });
      }

      const breakdown = computeLandedCost({
        items: lines.map((line) => ({
          unitPricePaise: line.unitPricePaise,
          quantity: line.quantity,
        })),
        deliveryFeePaise: shop.delivery_fee_paise,
        platformFeePaise: platformFee,
        taxBps,
      });

      const acceptedAtTarget =
        request.mode === "BID" &&
        lines.every((line) => {
          const item = itemsById.get(line.requestItemId)!;
          const target = item.target_unit_price_paise;
          return target !== null && line.unitPricePaise <= target;
        });
      const status = acceptedAtTarget ? "ACCEPTED_AT_TARGET" : "COUNTERED";

      const offerResult = await client.query<OfferRow>(
        `INSERT INTO shop_offers (request_id, shop_id, status, items_total_paise, delivery_fee_paise,
                                  platform_fee_paise, tax_paise, total_paise, eta_minutes, distance_m, note, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,
                 COALESCE((SELECT distance_m FROM request_shops WHERE request_id = $1 AND shop_id = $2), 0),
                 $10,$11)
         ON CONFLICT (request_id, shop_id) DO UPDATE SET
           status = EXCLUDED.status,
           items_total_paise = EXCLUDED.items_total_paise,
           delivery_fee_paise = EXCLUDED.delivery_fee_paise,
           platform_fee_paise = EXCLUDED.platform_fee_paise,
           tax_paise = EXCLUDED.tax_paise,
           total_paise = EXCLUDED.total_paise,
           eta_minutes = EXCLUDED.eta_minutes,
           distance_m = EXCLUDED.distance_m,
           note = EXCLUDED.note,
           expires_at = EXCLUDED.expires_at,
           updated_at = now()
         RETURNING *`,
        [
          requestId,
          shop.id,
          status,
          breakdown.itemsTotalPaise,
          breakdown.deliveryFeePaise,
          breakdown.platformFeePaise,
          breakdown.taxPaise,
          breakdown.totalPaise,
          input.etaMinutes,
          input.note ?? null,
          offerExpiresAt,
        ],
      );
      const offer = offerResult.rows[0]!;

      await client.query("DELETE FROM offer_items WHERE offer_id = $1", [offer.id]);
      for (const line of lines) {
        await client.query(
          `INSERT INTO offer_items (offer_id, request_item_id, shop_product_id, quantity, unit_price_paise)
           VALUES ($1,$2,$3,$4,$5)`,
          [offer.id, line.requestItemId, line.shopProductId, line.quantity, line.unitPricePaise],
        );
      }

      await client.query(
        `UPDATE shop_offers SET distance_m = COALESCE(
           (SELECT distance_m FROM request_shops WHERE request_id = $1 AND shop_id = $2), 0)
         WHERE id = $3`,
        [requestId, shop.id, offer.id],
      );
      await client.query("UPDATE price_requests SET status = 'OFFERS_RECEIVED' WHERE id = $1", [
        requestId,
      ]);
      await client.query(
        "UPDATE request_shops SET responded_at = now() WHERE request_id = $1 AND shop_id = $2",
        [requestId, shop.id],
      );
      await client.query(
        `INSERT INTO bidding_events (request_id, offer_id, actor_id, actor_role, event_type, payload)
         VALUES ($1,$2,$3,'MERCHANT','OFFER_SUBMITTED',$4::jsonb)`,
        [requestId, offer.id, shop.owner_user_id, JSON.stringify({ status, total: breakdown.totalPaise })],
      );

      return { offer, breakdown, customerId: request.customer_id };
    });

    this.realtime.emitToCustomer(outcome.customerId, "bid.offer.created", {
      requestId,
      offerId: outcome.offer.id,
      shopId: shop.id,
      status: outcome.offer.status,
      totalPaise: outcome.offer.total_paise,
    });

    return this.offerDetail(outcome.offer.id);
  }

  async rejectRequest(shop: ShopRow, requestId: string) {
    await this.db.query(
      "UPDATE request_shops SET responded_at = now() WHERE request_id = $1 AND shop_id = $2",
      [requestId, shop.id],
    );
    await this.db.query(
      `INSERT INTO bidding_events (request_id, actor_id, actor_role, event_type)
       VALUES ($1,$2,'MERCHANT','REQUEST_DECLINED')`,
      [requestId, shop.owner_user_id],
    );
    return { requestId, shopId: shop.id, status: "DECLINED" };
  }

  async listOffers(requestId: string, customerId: string) {
    const request = await this.db.one<RequestRow>(
      "SELECT * FROM price_requests WHERE id = $1 AND customer_id = $2",
      [requestId, customerId],
    );
    if (!request) throw AppError.notFound("request_not_found", "Request not found");

    const offers = await this.db.query<OfferRow & { shop_name: string; shop_rating: string | number; shop_area: string | null }>(
      `SELECT o.*, s.name AS shop_name, s.rating AS shop_rating, s.area AS shop_area
         FROM shop_offers o JOIN shops s ON s.id = o.shop_id
        WHERE o.request_id = $1
        ORDER BY o.total_paise`,
      [requestId],
    );

    const live = offers.map((offer) => ({
      offer,
      expired: offer.expires_at.getTime() <= Date.now(),
      selectable: isSelectableOffer(offer.status, offer.expires_at, new Date()),
    }));

    const ranked = rankOffers(
      live
        .filter((entry) => entry.selectable || entry.offer.status === "EXPIRED")
        .map((entry) => ({
          offerId: entry.offer.id,
          totalLandedCostPaise: entry.offer.total_paise,
          distanceM: entry.offer.distance_m,
          rating: Number(entry.offer.shop_rating),
          etaMinutes: entry.offer.eta_minutes,
          meta: entry,
        })),
    );

    return {
      items: ranked.map((entry) => {
        const rankedOffer = entry.offer.meta.offer;
        return {
          rank: entry.rank,
          score: Number(entry.score.toFixed(4)),
          factors: entry.factors,
          id: rankedOffer.id,
          status: rankedOffer.status,
          shop: {
            id: rankedOffer.shop_id,
            name: rankedOffer.shop_name,
            rating: Number(rankedOffer.shop_rating),
            area: rankedOffer.shop_area,
          },
          distanceM: rankedOffer.distance_m,
          etaMinutes: rankedOffer.eta_minutes,
          note: rankedOffer.note,
          expiresAt: rankedOffer.expires_at,
          breakdown: {
            itemsTotalPaise: rankedOffer.items_total_paise,
            deliveryFeePaise: rankedOffer.delivery_fee_paise,
            platformFeePaise: rankedOffer.platform_fee_paise,
            taxPaise: rankedOffer.tax_paise,
            totalPaise: rankedOffer.total_paise,
          },
          selection: {
            selectable: entry.offer.meta.selectable,
            expired: entry.offer.meta.expired,
          },
        };
      }),
    };
  }

  async selectOffer(offerId: string, customerId: string) {
    const result = await this.db.tx(async (client) => {
      const offerResult = await client.query<OfferRow & { customer_id: string }>(
        `SELECT o.*, pr.customer_id
           FROM shop_offers o JOIN price_requests pr ON pr.id = o.request_id
          WHERE o.id = $1 FOR UPDATE OF o, pr`,
        [offerId],
      );
      const offer = offerResult.rows[0];
      if (!offer) throw AppError.notFound("offer_not_found", "Offer not found");
      if (offer.customer_id !== customerId) {
        throw AppError.forbidden("offer_not_yours", "This offer belongs to another customer");
      }
      if (!isSelectableOffer(offer.status, offer.expires_at, new Date())) {
        throw AppError.conflict("offer_not_selectable", "This offer can no longer be selected", {
          status: offer.status,
        });
      }

      const lines = await client.query<{ shop_product_id: string; quantity: number; stock_qty: number; name: string }>(
        `SELECT oi.shop_product_id, oi.quantity, sp.stock_qty, p.name
           FROM offer_items oi
           JOIN shop_products sp ON sp.id = oi.shop_product_id
           JOIN products p ON p.id = sp.product_id
          WHERE oi.offer_id = $1
          FOR UPDATE OF sp`,
        [offerId],
      );
      for (const line of lines.rows) {
        if (line.stock_qty < line.quantity) {
          await client.query("UPDATE shop_offers SET status = 'INVALIDATED' WHERE id = $1", [offerId]);
          throw AppError.conflict("stock_changed", `Stock changed for ${line.name}`, {
            available: line.stock_qty,
            requested: line.quantity,
          });
        }
      }

      await client.query("UPDATE shop_offers SET status = 'SELECTED' WHERE id = $1", [offerId]);
      await client.query(
        `UPDATE shop_offers SET status = 'INVALIDATED'
          WHERE request_id = $1 AND id <> $2 AND status IN ('SUBMITTED','ACCEPTED_AT_TARGET','COUNTERED')`,
        [offer.request_id, offerId],
      );
      await client.query("UPDATE price_requests SET status = 'SELECTED' WHERE id = $1", [
        offer.request_id,
      ]);
      await client.query(
        `INSERT INTO bidding_events (request_id, offer_id, actor_id, actor_role, event_type)
         VALUES ($1,$2,$3,'CUSTOMER','OFFER_SELECTED')`,
        [offer.request_id, offerId, customerId],
      );
      return offer;
    });

    this.realtime.emitToShop(result.shop_id, "bid.offer.selected", {
      requestId: result.request_id,
      offerId: result.id,
      totalPaise: result.total_paise,
    });

    return this.offerDetail(result.id);
  }

  async offerDetail(offerId: string) {
    const offer = await this.db.one<OfferRow & { shop_name: string; shop_rating: string | number }>(
      `SELECT o.*, s.name AS shop_name, s.rating AS shop_rating
         FROM shop_offers o JOIN shops s ON s.id = o.shop_id WHERE o.id = $1`,
      [offerId],
    );
    if (!offer) throw AppError.notFound("offer_not_found", "Offer not found");
    const lines = await this.db.query(
      `SELECT oi.*, p.name, p.brand, p.unit, p.pack_size, ri.quantity AS requested_quantity
         FROM offer_items oi
         JOIN request_items ri ON ri.id = oi.request_item_id
         JOIN products p ON p.id = ri.product_id
        WHERE oi.offer_id = $1`,
      [offerId],
    );
    return {
      id: offer.id,
      requestId: offer.request_id,
      shop: { id: offer.shop_id, name: offer.shop_name, rating: Number(offer.shop_rating) },
      status: offer.status,
      items: lines,
      breakdown: {
        itemsTotalPaise: offer.items_total_paise,
        deliveryFeePaise: offer.delivery_fee_paise,
        platformFeePaise: offer.platform_fee_paise,
        taxPaise: offer.tax_paise,
        totalPaise: offer.total_paise,
      },
      etaMinutes: offer.eta_minutes,
      distanceM: offer.distance_m,
      note: offer.note,
      expiresAt: offer.expires_at,
      createdAt: offer.created_at,
    };
  }

  /** Expiry sweep; safe to run repeatedly and on many instances. */
  async sweepExpired(): Promise<{ requests: number; offers: number }> {
    const requests = await this.db.query(
      `UPDATE price_requests SET status = 'EXPIRED'
        WHERE status = ANY($1::text[]) AND expires_at <= now()
        RETURNING id`,
      [[...OPEN_REQUEST_STATUSES]],
    );
    const offers = await this.db.query(
      `UPDATE shop_offers SET status = 'EXPIRED'
        WHERE status IN ('SUBMITTED','ACCEPTED_AT_TARGET','COUNTERED') AND expires_at <= now()
        RETURNING id, request_id`,
      [],
    );
    for (const offer of offers as { id: string; request_id: string }[]) {
      const row = await this.db.one<{ customer_id: string }>(
        "SELECT customer_id FROM price_requests WHERE id = $1",
        [offer.request_id],
      );
      if (row) {
        this.realtime.emitToCustomer(row.customer_id, "bid.offer.expired", {
          offerId: offer.id,
          requestId: offer.request_id,
        });
      }
    }
    return { requests: requests.length, offers: offers.length };
  }

  presentRequest(request: RequestRow) {
    return {
      id: request.id,
      mode: request.mode,
      status: request.status,
      radiusM: request.radius_m,
      location: { lat: request.lat, lng: request.lng },
      notes: request.notes,
      expiresAt: request.expires_at,
      createdAt: request.created_at,
    };
  }

  private async resolveLocation(customerId: string, input: CreateRequestInput) {
    if (input.addressId) {
      const address = await this.db.one<{ id: string; lat: number; lng: number }>(
        "SELECT id, lat, lng FROM addresses WHERE id = $1 AND customer_id = $2",
        [input.addressId, customerId],
      );
      if (!address) throw AppError.notFound("address_not_found", "Delivery address not found");
      return { addressId: address.id, lat: address.lat, lng: address.lng };
    }
    if (typeof input.lat === "number" && typeof input.lng === "number") {
      if (input.lat < -90 || input.lat > 90 || input.lng < -180 || input.lng > 180) {
        throw AppError.badRequest("invalid_coordinate", "lat/lng are out of range");
      }
      return { addressId: null, lat: input.lat, lng: input.lng };
    }
    throw AppError.badRequest(
      "location_required",
      "Provide addressId or a lat/lng pair for the delivery location",
    );
  }

  private async requestItems(requestIds: string[]): Promise<Map<string, RequestItemRow[]>> {
    if (requestIds.length === 0) return new Map();
    const rows = await this.db.query<RequestItemRow>(
      `SELECT ri.*, p.name, p.brand, p.unit, p.pack_size, p.image_url
         FROM request_items ri JOIN products p ON p.id = ri.product_id
        WHERE ri.request_id = ANY($1::uuid[]) ORDER BY p.name`,
      [requestIds],
    );
    const map = new Map<string, RequestItemRow[]>();
    for (const row of rows) {
      const list = map.get(row.request_id) ?? [];
      list.push(row);
      map.set(row.request_id, list);
    }
    return map;
  }

  /** Exposed for tests and admin tooling: commission for an items total. */
  async estimateCommission(itemsTotalPaise: number): Promise<number> {
    const bps = await this.settings.number("commission_bps", this.config.commissionBps);
    return percentOf(itemsTotalPaise, bps);
  }
}
