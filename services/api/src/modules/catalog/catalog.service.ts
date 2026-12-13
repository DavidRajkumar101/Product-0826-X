import { Injectable } from "@nestjs/common";
import { computeLandedCost, type LandedCostBreakdown } from "@nego/domain";
import { AppError } from "../../common/errors";
import { Settings } from "../../common/settings.service";
import { AppConfig } from "../../config/app-config";
import { Db } from "../../db/db.service";

export interface ShopRow {
  id: string;
  owner_user_id: string;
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
  status: string;
  photo_data?: Buffer | null;
  photo_mime?: string | null;
  is_active: boolean;
  is_open: boolean;
  opens_at: string;
  closes_at: string;
  rating: string | number;
  rating_count: number;
  prep_time_minutes: number;
  delivery_fee_paise: number;
  min_order_paise: number;
  distance_m?: number;
}

export interface ListingRow {
  id: string;
  shop_id: string;
  product_id: string;
  price_paise: number;
  mrp_paise: number;
  min_price_paise: number;
  stock_qty: number;
  is_available: boolean;
  name: string;
  brand: string | null;
  unit: string;
  pack_size: string | null;
  image_url: string | null;
  category_id: string | null;
}

export interface BasketLine {
  shopProductId: string;
  quantity: number;
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly config: AppConfig,
  ) {}

  async categories() {
    const rows = await this.db.query<{
      id: string;
      parent_id: string | null;
      name: string;
      slug: string;
      sort_order: number;
    }>("SELECT id, parent_id, name, slug, sort_order FROM categories WHERE is_active ORDER BY sort_order, name");
    const byParent = new Map<string | null, typeof rows>();
    for (const row of rows) {
      const list = byParent.get(row.parent_id) ?? [];
      list.push(row);
      byParent.set(row.parent_id, list);
    }
    const build = (parentId: string | null): unknown[] =>
      (byParent.get(parentId) ?? []).map((row) => ({ ...row, children: build(row.id) }));
    return build(null);
  }

  async products(query: {
    q?: string;
    categoryId?: string;
    minPricePaise?: number;
    maxPricePaise?: number;
    limit: number;
    offset: number;
  }) {
    const params: unknown[] = [];
    const where: string[] = ["p.is_active"];
    if (query.q) {
      params.push(`%${query.q.trim()}%`);
      where.push(`(p.name ILIKE $${params.length} OR coalesce(p.brand,'') ILIKE $${params.length})`);
    }
    if (query.categoryId) {
      params.push(query.categoryId);
      where.push(`p.category_id = $${params.length}`);
    }
    const bestPrice = `(SELECT min(sp.price_paise) FROM shop_products sp
                JOIN shops s ON s.id = sp.shop_id
                WHERE sp.product_id = p.id AND sp.is_available AND sp.stock_qty > 0
                  AND s.status = 'APPROVED' AND s.is_active AND s.is_open)`;
    if (query.minPricePaise !== undefined) {
      params.push(query.minPricePaise);
      where.push(`${bestPrice} >= $${params.length}`);
    }
    if (query.maxPricePaise !== undefined) {
      params.push(query.maxPricePaise);
      where.push(`(${bestPrice}) IS NULL OR ${bestPrice} <= $${params.length}`);
    }
    params.push(query.limit, query.offset);
    const rows = await this.db.query(
      `SELECT p.id, p.name, p.brand, p.unit, p.pack_size, p.image_url, p.category_id,
              (SELECT min(sp.price_paise) FROM shop_products sp
                JOIN shops s ON s.id = sp.shop_id
               WHERE sp.product_id = p.id AND sp.is_available AND sp.stock_qty > 0
                 AND s.status = 'APPROVED' AND s.is_active AND s.is_open) AS best_price_paise,
              (SELECT count(DISTINCT sp.shop_id) FROM shop_products sp
                JOIN shops s ON s.id = sp.shop_id
               WHERE sp.product_id = p.id AND sp.is_available AND sp.stock_qty > 0
                 AND s.status = 'APPROVED' AND s.is_active AND s.is_open) AS shop_count
         FROM products p
        WHERE ${where.join(" AND ")}
        ORDER BY p.name
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { items: rows, limit: query.limit, offset: query.offset };
  }

  /** Lightweight autosuggest: top matching products and approved open shops. */
  async autosuggest(q: string, limit: number) {
    const term = q.trim();
    if (!term) return { products: [], shops: [] };
    const pattern = `${term}%`;
    const like = `%${term}%`;
    const [products, shops] = await Promise.all([
      this.db.query(
        `SELECT p.id, p.name, p.brand, p.unit, p.pack_size, p.image_url, p.category_id, 'product' AS kind
            FROM products p
           WHERE p.is_active AND (p.name ILIKE $1 OR coalesce(p.brand,'') ILIKE $2)
           ORDER BY p.name
           LIMIT $3`,
        [pattern, like, limit],
      ),
      this.db.query(
        `SELECT s.id, s.name, s.area, s.rating::text AS rating, s.rating_count, 'shop' AS kind
            FROM shops s
           WHERE s.status = 'APPROVED' AND s.is_active AND s.is_open
             AND (s.name ILIKE $1 OR coalesce(s.area,'') ILIKE $2)
           ORDER BY s.rating DESC, s.name
           LIMIT $3`,
        [pattern, like, limit],
      ),
    ]);
    return { products, shops };
  }

  /** Public, approved reviews for a shop — all tied to a delivered order, hence verified. */
  async shopReviews(shopId: string, limit = 20) {
    await this.requirePublicShop(shopId);
    const rows = await this.db.query<{
      id: string;
      reviewer_display_name: string;
      rating: number;
      comment: string | null;
      order_code: string;
      created_at: Date;
    }>(
      `SELECT f.id,
              COALESCE(cp.display_name, 'Customer') AS reviewer_display_name,
              f.rating, f.comment, o.code AS order_code, f.created_at
         FROM order_feedback f
         JOIN orders o ON o.id = f.order_id
         LEFT JOIN customer_profiles cp ON cp.user_id = f.reviewer_user_id
        WHERE f.target_role = 'SHOP' AND f.target_shop_id = $1 AND f.status = 'APPROVED'
        ORDER BY f.created_at DESC
        LIMIT $2`,
      [shopId, limit],
    );
    return rows.map((row) => ({
      id: row.id,
      reviewer: row.reviewer_display_name,
      rating: row.rating,
      comment: row.comment,
      orderCode: row.order_code,
      verified: true, // order_feedback rows exist only for participants of a delivered order
      createdAt: row.created_at.toISOString(),
    }));
  }

  async product(id: string) {
    const row = await this.db.one(
      `SELECT id, name, brand, unit, pack_size, description, image_url, category_id
         FROM products WHERE id = $1 AND is_active`,
      [id],
    );
    if (!row) throw AppError.notFound("product_not_found", "Product not found");
    return row;
  }

  async requirePublicShop(id: string): Promise<ShopRow> {
    const shop = await this.db.one<ShopRow>("SELECT * FROM shops WHERE id = $1", [id]);
    if (!shop || shop.status !== "APPROVED" || !shop.is_active) {
      throw AppError.notFound("shop_not_found", "Shop not found");
    }
    return shop;
  }

  async shop(id: string) {
    const shop = await this.requirePublicShop(id);
    const categories = await this.db.query(
      `SELECT c.id, c.name, count(*)::int AS product_count
         FROM shop_products sp
         JOIN products p ON p.id = sp.product_id
         LEFT JOIN categories c ON c.id = p.category_id
        WHERE sp.shop_id = $1 AND sp.is_available AND p.is_active
        GROUP BY c.id, c.name ORDER BY c.name NULLS LAST`,
      [id],
    );
    return { ...this.presentShop(shop), categories };
  }

  async listings(shopId: string, categoryId?: string) {
    const params: unknown[] = [shopId];
    let categoryFilter = "";
    if (categoryId) {
      params.push(categoryId);
      categoryFilter = `AND p.category_id = $${params.length}`;
    }
    const rows = await this.db.query<ListingRow>(
      `SELECT sp.id, sp.shop_id, sp.product_id, sp.price_paise, sp.mrp_paise, sp.min_price_paise,
              sp.stock_qty, sp.is_available, p.name, p.brand, p.unit, p.pack_size, p.image_url,
              p.category_id
         FROM shop_products sp
         JOIN products p ON p.id = sp.product_id
        WHERE sp.shop_id = $1 AND p.is_active ${categoryFilter}
        ORDER BY p.name`,
      params,
    );
    return rows.map((row) => ({
      ...row,
      inStock: row.is_available && row.stock_qty > 0,
      discountPct:
        row.mrp_paise > row.price_paise
          ? Math.round(((row.mrp_paise - row.price_paise) / row.mrp_paise) * 100)
          : 0,
    }));
  }

  /** Cart preview for fixed-price shopping: shows the real landed cost. */
  async quoteForBasket(shopId: string, lines: BasketLine[]): Promise<LandedCostBreakdown> {
    if (lines.length === 0) throw AppError.badRequest("empty_basket", "Basket is empty");
    const shop = await this.requirePublicShop(shopId);

    const ids = lines.map((line) => line.shopProductId);
    const listings = await this.db.query<{ id: string; price_paise: number; stock_qty: number; is_available: boolean; name: string }>(
      "SELECT sp.id, sp.price_paise, sp.stock_qty, sp.is_available, p.name FROM shop_products sp JOIN products p ON p.id = sp.product_id WHERE sp.id = ANY($1::uuid[]) AND sp.shop_id = $2",
      [ids, shopId],
    );
    const byId = new Map(listings.map((listing) => [listing.id, listing]));

    const platformFee = await this.settings.number("platform_fee_paise", this.config.platformFeePaise);
    const taxBps = await this.settings.number("tax_bps", this.config.taxBps);

    return computeLandedCost({
      items: lines.map((line) => {
        const listing = byId.get(line.shopProductId);
        if (!listing) {
          throw AppError.badRequest("listing_not_in_shop", "A basket item does not belong to this shop", {
            shopProductId: line.shopProductId,
          });
        }
        if (!listing.is_available || listing.stock_qty < line.quantity) {
          throw AppError.conflict("insufficient_stock", `Not enough stock for ${listing.name}`, {
            shopProductId: listing.id,
            available: listing.stock_qty,
            requested: line.quantity,
          });
        }
        return { unitPricePaise: listing.price_paise, quantity: line.quantity };
      }),
      deliveryFeePaise: shop.delivery_fee_paise,
      platformFeePaise: platformFee,
      taxBps,
    });
  }

  // ----------------------------------------------------------- merchant

  async createShop(
    ownerUserId: string,
    input: {
      name: string;
      description?: string;
      phone?: string;
      addressLine: string;
      area?: string;
      pincode?: string;
      lat: number;
      lng: number;
      deliveryFeePaise?: number;
      minOrderPaise?: number;
      prepTimeMinutes?: number;
    },
  ) {
    const existing = await this.db.one<{ count: string }>(
      "SELECT count(*)::text AS count FROM shops WHERE owner_user_id = $1",
      [ownerUserId],
    );
    if (Number(existing?.count ?? 0) >= 5) {
      throw AppError.conflict("shop_limit_reached", "A merchant can own at most 5 shops");
    }
    const slugBase = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    const slug = `${slugBase || "shop"}-${Math.random().toString(36).slice(2, 7)}`;

    return this.db
      .one<ShopRow>(
        `INSERT INTO shops (owner_user_id, name, slug, description, phone, address_line, area, pincode,
                          lat, lng, delivery_fee_paise, min_order_paise, prep_time_minutes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [
          ownerUserId,
          input.name,
          slug,
          input.description ?? null,
          input.phone ?? null,
          input.addressLine,
          input.area ?? null,
          input.pincode ?? null,
          input.lat,
          input.lng,
          input.deliveryFeePaise ?? 2000,
          input.minOrderPaise ?? 0,
          input.prepTimeMinutes ?? 15,
        ],
      )
      .then((shop) => {
        if (!shop) throw AppError.internal("shop_create_failed", "Shop could not be created");
        return shop;
      });
  }

  async myShops(ownerUserId: string) {
    const rows = await this.db.query<ShopRow>(
      "SELECT * FROM shops WHERE owner_user_id = $1 ORDER BY created_at",
      [ownerUserId],
    );
    return rows.map((shop) => this.presentShop(shop));
  }

  async updateShop(
    ownerUserId: string,
    shopId: string,
    patch: Partial<{
      name: string;
      description: string;
      phone: string;
      addressLine: string;
      area: string;
      pincode: string;
      lat: number;
      lng: number;
      isOpen: boolean;
      isActive: boolean;
      deliveryFeePaise: number;
      minOrderPaise: number;
      prepTimeMinutes: number;
      opensAt: string;
      closesAt: string;
    }>,
  ) {
    const shop = await this.assertOwnedShop(ownerUserId, shopId);
    const changesIdentity = patch.name !== undefined || patch.description !== undefined ||
      patch.phone !== undefined || patch.addressLine !== undefined || patch.area !== undefined ||
      patch.pincode !== undefined || patch.lat !== undefined || patch.lng !== undefined;
    if (changesIdentity && !["DRAFT", "REJECTED"].includes(shop.status)) {
      throw AppError.conflict("review_locked", "Shop identity details can be edited only during draft or rejection");
    }
    if (patch.isOpen === true && (shop.status !== "APPROVED" || !shop.is_active)) {
      throw AppError.forbidden("shop_not_approved", "Admin approval is required before opening the shop");
    }
    const updated = await this.db.one<ShopRow>(
      `UPDATE shops SET
         name = COALESCE($3, name),
         description = COALESCE($4, description),
         phone = COALESCE($5, phone),
         address_line = COALESCE($6, address_line),
         area = COALESCE($7, area),
         pincode = COALESCE($8, pincode),
         lat = COALESCE($9, lat),
         lng = COALESCE($10, lng),
         is_open = COALESCE($11, is_open),
         is_active = COALESCE($12, is_active),
         delivery_fee_paise = COALESCE($13, delivery_fee_paise),
         min_order_paise = COALESCE($14, min_order_paise),
         prep_time_minutes = COALESCE($15, prep_time_minutes),
         opens_at = COALESCE($16::time, opens_at),
         closes_at = COALESCE($17::time, closes_at)
       WHERE id = $1 AND owner_user_id = $2
       RETURNING *`,
      [
        shop.id,
        ownerUserId,
        patch.name ?? null,
        patch.description ?? null,
        patch.phone ?? null,
        patch.addressLine ?? null,
        patch.area ?? null,
        patch.pincode ?? null,
        patch.lat ?? null,
        patch.lng ?? null,
        patch.isOpen ?? null,
        patch.isActive ?? null,
        patch.deliveryFeePaise ?? null,
        patch.minOrderPaise ?? null,
        patch.prepTimeMinutes ?? null,
        patch.opensAt ?? null,
        patch.closesAt ?? null,
      ],
    );
    return this.presentShop(updated!);
  }

  async assertOwnedShop(ownerUserId: string, shopId?: string): Promise<ShopRow> {
    const shop = shopId
      ? await this.db.one<ShopRow>("SELECT * FROM shops WHERE id = $1 AND owner_user_id = $2", [
          shopId,
          ownerUserId,
        ])
      : await this.db.one<ShopRow>(
          "SELECT * FROM shops WHERE owner_user_id = $1 ORDER BY created_at LIMIT 1",
          [ownerUserId],
        );
    if (!shop) throw AppError.forbidden("shop_not_owned", "No shop is linked to this account");
    return shop;
  }

  async requireApprovedShop(ownerUserId: string, shopId?: string): Promise<ShopRow> {
    const shop = await this.assertOwnedShop(ownerUserId, shopId);
    if (shop.status !== "APPROVED") {
      throw AppError.forbidden("shop_not_approved", `Shop is ${shop.status.toLowerCase()}`);
    }
    if (!shop.is_active) throw AppError.forbidden("shop_inactive", "Shop is deactivated");
    return shop;
  }

  async upsertListing(
    shop: ShopRow,
    input: {
      productId: string;
      pricePaise: number;
      mrpPaise?: number;
      minPricePaise?: number;
      stockQty: number;
      isAvailable?: boolean;
    },
  ) {
    const product = await this.db.one("SELECT id, name FROM products WHERE id = $1 AND is_active", [
      input.productId,
    ]);
    if (!product) throw AppError.notFound("product_not_found", "Product not found");
    if (input.pricePaise <= 0) {
      throw AppError.badRequest("invalid_price", "pricePaise must be positive");
    }
    const minPrice = input.minPricePaise ?? Math.floor(input.pricePaise * 0.8);
    if (minPrice > input.pricePaise) {
      throw AppError.badRequest("invalid_min_price", "minPricePaise cannot exceed pricePaise");
    }
    const mrp = input.mrpPaise ?? input.pricePaise;

    return this.db.one(
      `INSERT INTO shop_products (shop_id, product_id, price_paise, mrp_paise, min_price_paise, stock_qty, is_available)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (shop_id, product_id) DO UPDATE SET
         price_paise = EXCLUDED.price_paise,
         mrp_paise = EXCLUDED.mrp_paise,
         min_price_paise = EXCLUDED.min_price_paise,
         stock_qty = EXCLUDED.stock_qty,
         is_available = EXCLUDED.is_available,
         updated_at = now()
       RETURNING *`,
      [
        shop.id,
        input.productId,
        input.pricePaise,
        mrp,
        minPrice,
        input.stockQty,
        input.isAvailable ?? true,
      ],
    );
  }

  async updateListing(
    shop: ShopRow,
    listingId: string,
    patch: Partial<{ pricePaise: number; minPricePaise: number; stockQty: number; isAvailable: boolean }>,
  ) {
    const updated = await this.db.one(
      `UPDATE shop_products SET
         price_paise = COALESCE($3, price_paise),
         min_price_paise = LEAST(COALESCE($4, min_price_paise), COALESCE($3, price_paise)),
         stock_qty = COALESCE($5, stock_qty),
         is_available = COALESCE($6, is_available),
         updated_at = now()
       WHERE id = $1 AND shop_id = $2
       RETURNING *`,
      [
        listingId,
        shop.id,
        patch.pricePaise ?? null,
        patch.minPricePaise ?? null,
        patch.stockQty ?? null,
        patch.isAvailable ?? null,
      ],
    );
    if (!updated) throw AppError.notFound("listing_not_found", "Listing not found in this shop");
    return updated;
  }

  async proposeProduct(ownerUserId: string, input: {
    name: string;
    brand?: string;
    unit?: string;
    packSize?: string;
    categoryId?: string;
  }) {
    void ownerUserId;
    // Wave 5 go-live: a shopkeeper creating a product adds it to the *global*
    // catalogue directly (reusing an existing name returns that product), so
    // any shop can then list it with its own price/stock.
    const existing = await this.db.one<{ id: string; name: string; brand: string | null; unit: string; pack_size: string | null; is_active: boolean }>(
      `SELECT id, name, brand, unit, pack_size, is_active FROM products
        WHERE is_active AND lower(name) = lower($1)
        ORDER BY created_at LIMIT 1`,
      [input.name.trim()],
    );
    if (existing) return { ...existing, reused: true };
    return this.db.one(
      `INSERT INTO products (name, brand, unit, pack_size, category_id, is_active)
       VALUES ($1,$2,$3,$4,$5,true) RETURNING id, name, brand, unit, pack_size, is_active`,
      [input.name.trim(), input.brand ?? null, input.unit ?? "pc", input.packSize ?? null, input.categoryId ?? null],
    );
  }

  presentShop(shop: ShopRow) {
    return {
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      description: shop.description,
      phone: shop.phone,
      address: {
        line: shop.address_line,
        area: shop.area,
        city: shop.city,
        pincode: shop.pincode,
        lat: shop.lat,
        lng: shop.lng,
      },
      status: shop.status,
      isActive: shop.is_active,
      isOpen: shop.is_open,
      photoUrl: shop.photo_mime && shop.status === "APPROVED" && shop.is_active
        ? `/shops/${shop.id}/photo`
        : null,
      isAcceptingOrders: shop.status === "APPROVED" && shop.is_active && shop.is_open,
      hours: { opensAt: shop.opens_at, closesAt: shop.closes_at },
      rating: Number(shop.rating),
      ratingCount: shop.rating_count,
      prepTimeMinutes: shop.prep_time_minutes,
      deliveryFeePaise: shop.delivery_fee_paise,
      minOrderPaise: shop.min_order_paise,
      ...(shop.distance_m !== undefined ? { distanceM: Math.round(shop.distance_m) } : {}),
    };
  }

  // ------------------------------------------------------------- slots

  async publicSlots(shopId: string) {
    const rows = await this.db.query<{
      id: string; start_minute: number; end_minute: number; capacity: number; used: string;
    }>(
      `SELECT s.id, s.start_minute, s.end_minute, s.capacity,
              (SELECT count(*)::text FROM orders o WHERE o.slot_id = s.id AND o.created_at::date = current_date
                AND o.status NOT IN ('CANCELLED','REFUNDED','CANCELLATION_REQUESTED')) AS used
         FROM shop_delivery_slots s
        WHERE s.shop_id = $1 AND s.active
        ORDER BY s.start_minute`,
      [shopId],
    );
    const label = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    return rows.map((row) => ({
      id: row.id,
      start: label(row.start_minute),
      end: label(row.end_minute),
      capacity: row.capacity,
      used: Number(row.used),
      remaining: Math.max(row.capacity - Number(row.used), 0),
    }));
  }

  async mySlots(ownerUserId: string) {
    const shop = await this.assertOwnedShop(ownerUserId);
    const rows = await this.db.query(
      `SELECT id, start_minute, end_minute, capacity, active, created_at
         FROM shop_delivery_slots WHERE shop_id = $1 ORDER BY start_minute`,
      [shop.id],
    );
    return rows.map((row) => ({
      id: row.id,
      startMinute: row.start_minute,
      endMinute: row.end_minute,
      capacity: row.capacity,
      active: row.active,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async createSlot(
    ownerUserId: string,
    input: { startMinute: number; endMinute: number; capacity: number },
  ) {
    const shop = await this.requireApprovedShop(ownerUserId);
    if (
      !Number.isInteger(input.startMinute) || !Number.isInteger(input.endMinute) ||
      input.startMinute < 0 || input.endMinute > 1440 || input.endMinute <= input.startMinute
    ) {
      throw AppError.badRequest("invalid_slot_window", "Slot must be within one day, start before end");
    }
    if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 100) {
      throw AppError.badRequest("invalid_capacity", "Capacity must be between 1 and 100");
    }
    const row = await this.db.one(
      `INSERT INTO shop_delivery_slots (shop_id, start_minute, end_minute, capacity)
       VALUES ($1, $2, $3, $4) RETURNING id, start_minute, end_minute, capacity, active, created_at`,
      [shop.id, input.startMinute, input.endMinute, input.capacity],
    );
    return row;
  }

  async setSlotActive(ownerUserId: string, slotId: string, active: boolean) {
    const shop = await this.assertOwnedShop(ownerUserId);
    const row = await this.db.one(
      `UPDATE shop_delivery_slots SET active = $3 WHERE id = $1 AND shop_id = $2 RETURNING id, active`,
      [slotId, shop.id, active],
    );
    if (!row) throw AppError.notFound("slot_not_found", "Slot not found for this shop");
    return row;
  }

  // -------------------------------------------------------- analytics

  /** Merchant analytics: last 14 days of GMV/orders plus top listings. */
  async merchantAnalytics(ownerUserId: string) {
    const shop = await this.assertOwnedShop(ownerUserId);
    const daily = await this.db.query<{
      day: string; orders: string; gmv_paise: string;
    }>(
      `SELECT to_char(o.created_at::date, 'YYYY-MM-DD') AS day,
              count(*)::text AS orders,
              sum(o.total_paise)::text AS gmv_paise
         FROM orders o
        WHERE o.shop_id = $1 AND o.created_at > now() - interval '14 days'
        GROUP BY o.created_at::date
        ORDER BY o.created_at::date`,
      [shop.id],
    );
    // Prep time per order from the event log (accepted -> ready), merged by day in JS.
    const prepRows = await this.db.query<{ order_id: string; day: string; prep_min: string }>(
      `SELECT e.order_id, to_char(o.created_at::date, 'YYYY-MM-DD') AS day,
              extract(epoch from (r.created_at - e.created_at)) / 60 AS prep_min
         FROM order_events e
         JOIN order_events r ON r.order_id = e.order_id AND r.to_status = 'READY_FOR_PICKUP' AND r.created_at > e.created_at
         JOIN orders o ON o.id = e.order_id
        WHERE e.to_status = 'SHOP_ACCEPTED' AND o.shop_id = $1 AND o.created_at > now() - interval '14 days'`,
      [shop.id],
    );
    const prepByDay = new Map<string, { total: number; count: number }>();
    for (const row of prepRows) {
      const bucket = prepByDay.get(row.day) ?? { total: 0, count: 0 };
      bucket.total += Number(row.prep_min);
      bucket.count += 1;
      prepByDay.set(row.day, bucket);
    }
    const top = await this.db.query<{ name: string; qty: string; revenue_paise: string }>(
      `SELECT oi.name_snapshot AS name, sum(oi.quantity)::text AS qty, sum(oi.line_total_paise)::text AS revenue_paise
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.shop_id = $1 AND o.created_at > now() - interval '14 days'
        GROUP BY oi.name_snapshot ORDER BY revenue_paise DESC LIMIT 8`,
      [shop.id],
    );
    const totals = await this.db.one<{ orders: string; gmv_paise: string; customers: string; rating: string }>(
      `SELECT count(*)::text AS orders, COALESCE(sum(total_paise), 0)::text AS gmv_paise,
              count(DISTINCT customer_id)::text AS customers, '' AS rating
         FROM orders WHERE shop_id = $1`,
      [shop.id],
    );
    return {
      shopId: shop.id,
      lifetime: {
        orders: Number(totals?.orders ?? 0),
        gmvPaise: Number(totals?.gmv_paise ?? 0),
        distinctCustomers: Number(totals?.customers ?? 0),
        rating: Number(shop.rating),
        ratingCount: shop.rating_count,
      },
      daily: daily.map((row) => {
        const prep = prepByDay.get(row.day);
        return {
          day: row.day,
          orders: Number(row.orders),
          gmvPaise: Number(row.gmv_paise),
          avgPrepMinutes: prep && prep.count > 0 ? prep.total / prep.count : null,
        };
      }),
      topProducts: top.map((row) => ({
        name: row.name,
        quantity: Number(row.qty),
        revenuePaise: Number(row.revenue_paise),
      })),
    };
  }
}
