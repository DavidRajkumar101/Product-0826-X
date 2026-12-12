import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from "@nestjs/common";
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, Length } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../../common/auth";
import { AppError } from "../../common/errors";
import { Settings } from "../../common/settings.service";
import { Db } from "../../db/db.service";
import { LedgerService } from "../ledger/ledger.service";
import { KycModule } from "../kyc/kyc.module";
import { KycService } from "../kyc/kyc.service";

interface DashboardCounts {
  orders_today: string;
  gmv_today: string;
  open_requests: string;
  offers_today: string;
  shops_approved: string;
  shops_pending: string;
  riders_online: string;
}

class ShopStatusDto {
  @IsOptional() @IsIn(["PENDING", "APPROVED", "SUSPENDED", "REJECTED"]) status?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @Length(0, 500) note?: string;
}

class ConfigDto {
  @IsString() key!: string;
  @IsObject() value!: Record<string, unknown> | unknown;
}

@Controller("admin")
@Roles("ADMIN")
export class AdminController {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly ledger: LedgerService,
    private readonly kyc: KycService,
  ) {}

  @Get("dashboard")
  async dashboard() {
    const counts = await this.db.one<DashboardCounts>(
      `SELECT
         (SELECT count(*) FROM orders WHERE created_at::date = current_date)::text AS orders_today,
         (SELECT COALESCE(sum(total_paise),0) FROM orders
           WHERE created_at::date = current_date
             AND status NOT IN ('CANCELLED','REFUNDED'))::text AS gmv_today,
         (SELECT count(*) FROM price_requests
           WHERE status IN ('SUBMITTED','SHOPS_NOTIFIED','OFFERS_RECEIVED','SELECTION_PENDING')
             AND expires_at > now())::text AS open_requests,
         (SELECT count(*) FROM shop_offers WHERE created_at::date = current_date)::text AS offers_today,
         (SELECT count(*) FROM shops WHERE status = 'APPROVED')::text AS shops_approved,
         (SELECT count(*) FROM shops WHERE status = 'PENDING')::text AS shops_pending,
         (SELECT count(*) FROM rider_profiles WHERE is_online)::text AS riders_online`,
    );
    const summary = await this.ledger.platformSummary();
    return {
      today: {
        orders: Number(counts?.orders_today ?? 0),
        gmvPaise: Number(counts?.gmv_today ?? 0),
        offers: Number(counts?.offers_today ?? 0),
      },
      live: {
        openRequests: Number(counts?.open_requests ?? 0),
        shopsApproved: Number(counts?.shops_approved ?? 0),
        shopsPending: Number(counts?.shops_pending ?? 0),
        ridersOnline: Number(counts?.riders_online ?? 0),
      },
      lifetime: summary,
      config: await this.settings.all(),
    };
  }

  @Get("shops")
  shops(@Query("status") status?: string) {
    return this.db.query(
      `SELECT s.id, s.name, s.slug, s.status, s.is_active, s.is_open, s.area,
              u.phone AS owner_phone,
              (SELECT count(*)::int FROM shop_products sp WHERE sp.shop_id = s.id) AS listing_count,
              s.created_at
         FROM shops s JOIN users u ON u.id = s.owner_user_id
        ${status ? "WHERE s.status = $1" : ""}
        ORDER BY s.created_at DESC LIMIT 100`,
      status ? [status] : [],
    );
  }

  @Patch("shops/:id")
  async updateShop(
    @CurrentUser() actor: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ShopStatusDto,
  ) {
    if (body.status === "PENDING") {
      throw AppError.badRequest("invalid_shop_transition", "Only the merchant can submit a shop for review");
    }
    if (body.status) {
      const reviewed = await this.kyc.reviewShop(
        actor.id,
        id,
        body.status as "APPROVED" | "REJECTED" | "SUSPENDED",
        body.note,
      );
      if (body.isActive !== undefined) {
        await this.db.query("UPDATE shops SET is_active = $2 WHERE id = $1", [id, body.isActive]);
      }
      return reviewed;
    }
    const updated = await this.db.one(
      `UPDATE shops SET is_active = COALESCE($2, is_active)
        WHERE id = $1 RETURNING id, name, status, is_active`,
      [id, body.isActive ?? null],
    );
    if (!updated) throw AppError.notFound("shop_not_found", "Shop not found");
    await this.audit(actor, "shop.status_changed", "shop", id, body);
    return updated;
  }

  @Get("orders")
  orders(@Query("status") status?: string) {
    return this.db.query(
      `SELECT o.id, o.code, o.status, o.mode, o.total_paise, o.payment_method, o.created_at,
              s.name AS shop_name, u.phone AS customer_phone
         FROM orders o
         JOIN shops s ON s.id = o.shop_id
         JOIN users u ON u.id = o.customer_id
        ${status ? "WHERE o.status = $1" : ""}
        ORDER BY o.created_at DESC LIMIT 100`,
      status ? [status] : [],
    );
  }

  @Get("requests")
  requests() {
    return this.db.query(
      `SELECT pr.id, pr.mode, pr.status, pr.created_at, pr.expires_at,
              count(DISTINCT o.id)::int AS offer_count,
              count(DISTINCT rs.shop_id)::int AS shop_count
         FROM price_requests pr
         LEFT JOIN shop_offers o ON o.request_id = pr.id
         LEFT JOIN request_shops rs ON rs.request_id = pr.id
        GROUP BY pr.id ORDER BY pr.created_at DESC LIMIT 100`,
    );
  }

  @Get("config")
  config() {
    return this.settings.all();
  }

  @Patch("config")
  async updateConfig(@CurrentUser() actor: AuthUser, @Body() body: ConfigDto) {
    await this.settings.set(body.key, body.value);
    await this.audit(actor, "config.updated", "platform_config", body.key, { value: body.value });
    return { key: body.key, value: body.value };
  }

  @Get("ledger/:orderId")
  orderLedger(@Param("orderId", new ParseUUIDPipe()) orderId: string) {
    return this.ledger.orderEntries(orderId);
  }

  @Get("audit")
  auditLog() {    return this.db.query(
      "SELECT id, actor_id, actor_role, action, entity, entity_id, payload, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 100",
    );
  }

  @Get("riders")
  riders() {
    return this.db.query(
      `SELECT rp.user_id, u.phone, rp.is_online, rp.rating, rp.vehicle_type, rp.last_location_at,
              (SELECT count(*)::int FROM delivery_jobs j WHERE j.rider_id = rp.user_id AND j.status = 'DELIVERED') AS deliveries
         FROM rider_profiles rp JOIN users u ON u.id = rp.user_id
        ORDER BY rp.is_online DESC, deliveries DESC LIMIT 100`,
    );
  }

  /** Approve a merchant-proposed product so it becomes globally searchable. */
  @Patch("products/:id")
  async activateProduct(
    @CurrentUser() actor: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    const updated = await this.db.one(
      "UPDATE products SET is_active = true WHERE id = $1 RETURNING id, name, is_active",
      [id],
    );
    if (!updated) throw AppError.notFound("product_not_found", "Product not found");
    await this.audit(actor, "product.activated", "product", id, {});
    return updated;
  }

  private async audit(
    actor: AuthUser,
    action: string,
    entity: string,
    entityId: string,
    payload: unknown,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO audit_logs (actor_id, actor_role, action, entity, entity_id, payload)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
      [actor.id, actor.role, action, entity, entityId, JSON.stringify(payload ?? {})],
    );
  }
}

@Module({ imports: [KycModule], controllers: [AdminController] })
export class AdminModule {}
