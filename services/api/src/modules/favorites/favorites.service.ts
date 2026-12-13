import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/errors";
import { Db } from "../../db/db.service";

@Injectable()
export class FavoritesService {
  constructor(private readonly db: Db) {}

  async list(userId: string) {
    const rows = await this.db.query<{
      shop_id: string; name: string; area: string | null; rating: number; rating_count: number;
      is_open: boolean; is_active: boolean; created_at: Date;
    }>(
      `SELECT f.shop_id, s.name, s.area, s.rating, s.rating_count, s.is_open, s.is_active, f.created_at
         FROM favorites f JOIN shops s ON s.id = f.shop_id
        WHERE f.user_id = $1 AND s.status = 'APPROVED'
        ORDER BY f.created_at DESC`,
      [userId],
    );
    return rows.map((row) => ({
      shopId: row.shop_id,
      name: row.name,
      area: row.area,
      rating: Number(row.rating),
      ratingCount: row.rating_count,
      isOpen: row.is_open,
      isAcceptingOrders: row.is_open && row.is_active,
      favoritedAt: row.created_at.toISOString(),
    }));
  }

  async add(userId: string, shopId: string) {
    const shop = await this.db.one<{ id: string; status: string }>(
      "SELECT id, status FROM shops WHERE id = $1",
      [shopId],
    );
    if (!shop || shop.status !== "APPROVED") {
      throw AppError.notFound("shop_not_found", "Shop not found");
    }
    await this.db.query(
      "INSERT INTO favorites (user_id, shop_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [userId, shopId],
    );
    return { favorited: true, shopId };
  }

  async remove(userId: string, shopId: string) {
    await this.db.query("DELETE FROM favorites WHERE user_id = $1 AND shop_id = $2", [userId, shopId]);
    return { favorited: false, shopId };
  }
}
